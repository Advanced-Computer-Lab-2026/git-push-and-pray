// Requirements 103/107/108: shared graduation rules.
// - Remaining courses = the student's curriculum minus courses already passed,
//   minus courses whose mandatory removal the Coordinator approved.
// - Failed remaining courses drive exit-exam eligibility (Req 108).
// - Plan validation enforces: full coverage, offering seasons, prerequisite
//   order and per-term credit-hour limits (Reqs 103 and 107).
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import { AppError } from '../utils/AppError.js';
import { isFailingGrade, loadCompletedResults } from '../utils/transcript.js';
import { calculateCreditAllowance, getStandardAllowanceForSemester } from '../utils/creditHours.js';
import { DEFAULT_OFFERING_SEASONS, PLAN_SEASONS } from '../constants/graduation.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

const codeKey = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Winter -> Spring -> Summer, then earlier academic years first.
const SEASON_RANK = { winter: 0, spring: 1, summer: 2 };
const termKey = ({ season, academicYear }) => `${season} ${academicYear}`;
const compareTerms = (a, b) =>
  String(a.academicYear).localeCompare(String(b.academicYear)) ||
  (SEASON_RANK[String(a.season).toLowerCase()] ?? 9) - (SEASON_RANK[String(b.season).toLowerCase()] ?? 9);

/**
 * The courses a student is required to complete. Matching rule (documented
 * assumption): a course belongs to the student's curriculum when its major
 * equals the student's major, or it is shared ('All') within the student's
 * faculty. Courses whose mandatory removal the Coordinator approved (Req 68)
 * are excluded.
 */
async function loadRequiredCourses(profile) {
  const major = String(profile.major ?? '').trim();
  const faculty = String(profile.faculty ?? '').trim();
  const or = [];
  if (major) or.push({ major });
  if (faculty) or.push({ major: 'All', faculty });
  if (!or.length) throw new AppError('The student has no major or faculty to resolve a curriculum from.', 422);

  const courses = await Course.find({ $or: or })
    .select('code name creditHours offeringSeason offeringSeasons prerequisites recommendedSemester courseType')
    .lean();
  if (!courses.length) {
    throw new AppError('No curriculum courses could be resolved for this student.', 422);
  }

  const removed = new Set((profile.approvedMandatoryCourseRemovals ?? []).map(String));
  return courses.filter((course) => !removed.has(String(course._id)));
}

/**
 * Computes the graduation status of a student: passed / remaining / failed courses.
 * @param {object} profile a StudentProfile document (lean or hydrated) with user, major, faculty
 */
export async function computeGraduationStatus(profile) {
  const userId = String(profile.user?._id ?? profile.user ?? '');
  const [required, results] = await Promise.all([
    loadRequiredCourses(profile),
    loadCompletedResults(userId),
  ]);

  const passedIds = new Set();
  const failedIds = new Set();
  for (const result of results) {
    const id = String(result.course._id);
    if (result.passed) {
      passedIds.add(id);
      failedIds.delete(id);
    } else if ((isFailingGrade(result.grade) || /%$/.test(result.grade)) && !passedIds.has(id)) {
      // Record grades arrive as percentages; transcript.js already decided `passed`,
      // anything not passed after an attempt counts as a failed attempt.
      failedIds.add(id);
    }
  }

  const remaining = required.filter((course) => !passedIds.has(String(course._id)));
  const failedRemaining = remaining.filter((course) => failedIds.has(String(course._id)));

  return {
    required,
    results,
    remaining,
    failedRemaining,
    passedIds,
    failedIds,
    remainingHours: remaining.reduce((sum, course) => sum + (Number(course.creditHours) || 0), 0),
  };
}

/**
 * The next three Winter/Spring/Summer terms a plan may use. Terms already
 * completed are skipped; when the database has no upcoming term rows, the
 * sequence is synthesised from the active academic year.
 */
export async function nextPlanTerms(limit = PLAN_SEASONS.length) {
  const terms = await AcademicTerm.find({ status: { $ne: 'Completed' } })
    .select('season academicYear status')
    .lean();
  const usable = terms
    .filter((term) => PLAN_SEASONS.includes(term.season))
    .sort(compareTerms)
    .map(({ season, academicYear }) => ({ season, academicYear }));
  if (usable.length >= limit) return dedupeTerms(usable).slice(0, limit);

  // Synthesise: take the newest active year present (or the calendar year) and
  // walk Winter -> Spring -> Summer across consecutive academic years.
  const years = dedupeTerms(usable).map((term) => term.academicYear);
  let [startYear] = String(years.at(-1) ?? new Date().getFullYear()).split('/');
  let year = Number(startYear);
  if (!Number.isFinite(year)) year = new Date().getFullYear();
  const seasons = [...PLAN_SEASONS];
  const generated = [];
  while (generated.length < limit) {
    for (const season of seasons) {
      const academicYear = `${year}/${year + 1}`;
      if (!dedupeTerms(usable).some((term) => termKey(term) === termKey({ season, academicYear }))) {
        generated.push({ season, academicYear });
        if (generated.length >= limit) break;
      }
    }
    year += 1;
  }
  return dedupeTerms([...usable, ...generated]).slice(0, limit);
}

function dedupeTerms(terms) {
  const seen = new Set();
  const out = [];
  for (const term of [...terms].sort(compareTerms)) {
    const key = termKey(term);
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ season: term.season, academicYear: term.academicYear });
    }
  }
  return out;
}

// Seasons a course may be placed in.
export function allowedSeasonsFor(course) {
  const seasons = (course.offeringSeasons ?? []).filter((season) => PLAN_SEASONS.includes(season));
  if (seasons.length) return seasons;
  if (course.offeringSeason && PLAN_SEASONS.includes(course.offeringSeason)) return [course.offeringSeason];
  const anySeason = (course.offeringSeasons ?? [])[0] ?? course.offeringSeason;
  if (anySeason && !PLAN_SEASONS.includes(anySeason)) return []; // e.g. Fall-only: not placeable
  return [...DEFAULT_OFFERING_SEASONS];
}

/**
 * Credit-hour limit of the i-th term of a plan (Req 103: standard or
 * separately approved limit). Assumption: the plan's consecutive terms map to
 * consecutive semesters starting from currentSemester + 1, and separately
 * approved extra hours (profile.approvedExtraHours) raise every term equally,
 * capped by the shared creditHours util.
 */
export function allowanceForPlanTerm(profile, termIndex) {
  const semester = Math.min(10, (Number(profile.currentSemester) || 8) + termIndex + 1);
  const allowance = calculateCreditAllowance(
    {
      currentSemester: semester,
      gpa: profile.gpa,
      academicStanding: profile.academicStanding,
    },
    { approvedExtraHours: Number(profile.approvedExtraHours) || 0 },
  );
  return { semester, ...allowance };
}

/**
 * Validates a graduation plan against Reqs 103/107 and returns machine-readable
 * errors plus, when valid, the exit-exam override applied to a single failed
 * unassigned course (an approved ExitExamRequest covering it).
 *
 * @param {object} params
 * @param {object} params.profile StudentProfile (with major/faculty/currentSemester/user)
 * @param {Array<{season:string, academicYear:string}>} params.terms ordered plan terms
 * @param {Array<{courseId:string, termKey:string}>} params.assignments
 * @param {Array<object>} params.approvedExams Approved ExitExamRequest docs for this student
 */
export async function validateGraduationPlan({ profile, terms, assignments, approvedExams = [] }) {
  const errors = [];
  const status = await computeGraduationStatus(profile);
  const { remaining, failedRemaining, passedIds } = status;

  if (!terms.length) {
    return { ok: false, errors: [{ field: 'terms', message: 'Choose at least one target term for the plan.' }], planTerms: [], exitExamOverride: null };
  }

  const termIndexByKey = new Map();
  const orderedTerms = dedupeTerms(terms);
  orderedTerms.forEach((term, index) => termIndexByKey.set(termKey(term), index));

  const remainingByCourseId = new Map(remaining.map((course) => [String(course._id), course]));
  const assignedByCourseId = new Map();
  const hoursByTermKey = new Map();

  for (const assignment of assignments) {
    const courseId = String(assignment.courseId);
    const key = String(assignment.termKey ?? '');
    if (!termIndexByKey.has(key)) {
      errors.push({ field: 'assignments', message: `A course was placed in a term that is not part of the plan.` });
      continue;
    }
    if (!remainingByCourseId.has(courseId)) {
      const course = status.required.find((item) => String(item._id) === courseId);
      const why = passedIds.has(courseId) ? 'is already passed' : course ? 'is not part of the remaining requirements' : 'is unknown';
      errors.push({ field: 'assignments', message: `Course ${course?.code ?? courseId} ${why} and cannot be assigned.` });
      continue;
    }
    if (assignedByCourseId.has(courseId)) {
      errors.push({ field: 'assignments', message: `${remainingByCourseId.get(courseId).code} is assigned more than once.` });
      continue;
    }
    assignedByCourseId.set(courseId, key);
    const course = remainingByCourseId.get(courseId);
    hoursByTermKey.set(key, (hoursByTermKey.get(key) ?? 0) + (Number(course.creditHours) || 0));

    // Offering seasons (Req 103).
    const allowed = allowedSeasonsFor(course);
    const season = key.split(' ')[0];
    if (!allowed.includes(season)) {
      errors.push({
        field: 'seasons',
        message: `${course.code} is not offered in ${season}${allowed.length ? ` (offered: ${allowed.join(', ')})` : ' in Winter/Spring/Summer at all'}.`,
      });
    }
  }

  // Coverage (Req 103): every remaining course assigned, with the Req 107
  // exception of exactly one failed course covered by an approved exit exam.
  const unassigned = remaining.filter((course) => !assignedByCourseId.has(String(course._id)));
  let exitExamOverride = null;
  if (unassigned.length === 1) {
    const [course] = unassigned;
    const covered = failedRemaining.some((item) => String(item._id) === String(course._id))
      ? approvedExams.find((exam) => String(exam.course) === String(course._id)) ?? null
      : null;
    if (covered) {
      exitExamOverride = { request: covered._id, course: course._id };
      unassigned.length = 0;
    }
  }
  if (unassigned.length) {
    errors.push({
      field: 'coverage',
      message: `Every remaining course must be assigned. Unassigned: ${unassigned.map((course) => course.code).join(', ')}.`,
    });
  }

  // Prerequisite order (Req 103): a prerequisite must be passed, removed,
  // exit-exam exempted, or placed in a strictly earlier plan term.
  const exemptIds = new Set([
    ...(exitExamOverride ? [String(exitExamOverride.course)] : []),
  ]);
  const codeToCourse = new Map();
  for (const course of [...status.required, ...status.results.map((result) => result.course)]) {
    codeToCourse.set(codeKey(course.code), course);
    codeToCourse.set(String(course._id), course);
  }
  for (const [courseId, key] of assignedByCourseId) {
    const course = remainingByCourseId.get(courseId);
    for (const rawPrereq of course.prerequisites ?? []) {
      const prereq = codeToCourse.get(OBJECT_ID.test(String(rawPrereq)) ? String(rawPrereq) : codeKey(rawPrereq));
      if (!prereq) continue; // external/unknown prerequisite: treated as satisfied
      const prereqId = String(prereq._id);
      if (passedIds.has(prereqId) || exemptIds.has(prereqId)) continue;
      const prereqTermKey = assignedByCourseId.get(prereqId);
      if (!prereqTermKey) {
        errors.push({
          field: 'prerequisites',
          message: `${course.code} requires ${prereq.code}, which must be passed or placed in an earlier term of the plan.`,
        });
        continue;
      }
      if (termIndexByKey.get(prereqTermKey) >= termIndexByKey.get(key)) {
        errors.push({
          field: 'prerequisites',
          message: `${prereq.code} must be placed in a term before ${course.code} (${prereq.code} is in ${prereqTermKey}, ${course.code} in ${key}).`,
        });
      }
    }
  }

  // Per-term credit-hour limit (Req 103).
  for (const [key, hours] of hoursByTermKey) {
    const index = termIndexByKey.get(key);
    const allowance = allowanceForPlanTerm(profile, index);
    if (hours > allowance.maxAllowedHours) {
      errors.push({
        field: 'creditHours',
        message: `${key} totals ${hours} credit hours, above the student's ${allowance.maxAllowedHours}-hour limit for that term.`,
      });
    }
  }

  return { ok: errors.length === 0, errors, planTerms: orderedTerms, exitExamOverride, status };
}

export const graduationTermKey = termKey;
export { getStandardAllowanceForSemester };
