import mongoose from 'mongoose';
import AcademicTerm from '../../models/AcademicTerm.js';
import Course from '../../models/Course.js';
import Enrollment from '../../models/Enrollment.js';
import StudentProfile from '../../models/StudentProfile.js';
import User from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { calculateCreditAllowance, isProbationStudent } from '../../utils/creditHours.js';
import { loadCompletedResults, SEASONS_ORDER } from '../../utils/transcript.js';
import { toCodeKey } from '../courseImportService.js';
import { isEligibleCourse } from '../mandatoryCourseSelectionService.js';
import { findProcessedScheduleForStudent } from '../scheduleReadService.js';
import { getMandatoryCourseCandidates } from '../view_advisor_failed_unattended_courses_service.js';
import {
  buildCourseGraphFromCourses,
  computeCriticalPath,
  courseBelongsToMajor,
  getUnlocksFromGraph,
  offeringSeasonsForCourse,
  resolveCourseSemester,
} from './courseGraph.js';
import {
  applyRepeatedCourseRule,
  DEFAULT_GERMAN_GRADE_SCALE,
  FAIL_POINT,
  getGradePoints,
  gradeToPoint,
  isPassingPoint,
  letterToGradePoint,
  loadGradeScaleConfig,
  PASSING_MAX_POINT,
  percentageToGradePoint,
  PROBATION_MIN_GPA,
  REPEATED_COURSE_RULE,
  snapToGradeScale,
} from './gradeScale.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;
const COURSE_SELECT =
  'code codeKey name creditHours lectureHours tutorialHours labHours courseType faculty major recommendedSemester additionalCohorts offeringSeason offeringSeasons prerequisites';

const codeKey = (value) => toCodeKey(String(value ?? ''));
const compactKey = (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase();

/**
 * Resolves a student by User._id, StudentProfile._id, or XX-XXXX studentId.
 */
export async function resolveStudentProfile(studentId) {
  const key = String(studentId ?? '').trim();
  const filter = OBJECT_ID.test(key)
    ? { $or: [{ user: key }, { _id: key }] }
    : STUDENT_ID_PATTERN.test(key)
      ? { studentId: key }
      : null;

  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);

  const profile = await StudentProfile.findOne(filter)
    .populate('user', 'fullName email role accountStatus')
    .populate('advisor', 'fullName email')
    .lean();

  if (!profile || !profile.user) {
    throw new AppError('Student not found.', 404);
  }

  return profile;
}

/**
 * Resolves the relevant academic term for status and critical-path calculations:
 * explicit termId -> active term -> earliest upcoming term -> latest term -> synthetic fallback.
 */
export async function resolveRelevantTerm(termId = null) {
  if (termId) {
    if (!mongoose.isValidObjectId(termId)) throw new AppError('Invalid termId.', 400);
    const term = await AcademicTerm.findById(termId).lean();
    if (!term) throw new AppError('Academic term not found.', 404);
    return term;
  }

  const active = await AcademicTerm.findOne({ status: 'Active' }).sort({ 'dates.termStart': 1, createdAt: -1 }).lean();
  if (active) return active;

  const upcoming = await AcademicTerm.findOne({ status: 'Upcoming' }).sort({ 'dates.termStart': 1, createdAt: 1 }).lean();
  if (upcoming) return upcoming;

  const latest = await AcademicTerm.findOne().sort({ 'dates.termStart': -1, createdAt: -1 }).lean();
  if (latest) return latest;

  const year = new Date().getFullYear();
  return { season: 'Spring', academicYear: `${year}/${year + 1}`, status: 'Upcoming' };
}

/**
 * Pure computation of student academic progress from preloaded records.
 */
export function computeStudentProgressFromData({
  profile,
  user = profile?.user,
  results = [],
  currentCourses = [],
  mandatoryCandidates = [],
  majorCourses = [],
}) {
  const seasonRank = (season) => {
    const idx = SEASONS_ORDER.indexOf(season);
    return idx >= 0 ? idx : SEASONS_ORDER.length;
  };
  const orderedResults = [...results].sort((a, b) => {
    const yearCmp = String(a?.academicYear || '').localeCompare(String(b?.academicYear || ''));
    if (yearCmp !== 0) return yearCmp;
    return seasonRank(a?.season) - seasonRank(b?.season);
  });

  const passedByKey = new Map();
  const failedAttemptByKey = new Map();

  for (const result of orderedResults) {
    if (!result?.course?.code) continue;
    const key = codeKey(result.course.code);
    if (result.passed) {
      passedByKey.set(key, {
        courseId: result.course._id ? String(result.course._id) : null,
        code: result.course.code,
        name: result.course.name || result.course.code,
        creditHours: Number(result.course.creditHours) || 0,
        grade: result.grade || '',
        gradePoint: gradeToPoint(result.grade),
        term: result.term || '',
        season: result.season || '',
        academicYear: result.academicYear || '',
      });
      failedAttemptByKey.delete(key);
    } else if (!passedByKey.has(key)) {
      failedAttemptByKey.set(key, {
        courseId: result.course._id ? String(result.course._id) : null,
        code: result.course.code,
        name: result.course.name || result.course.code,
        creditHours: Number(result.course.creditHours) || 0,
        latestGrade: result.grade || 'F',
        term: result.term || '',
        mandatoryReasons: ['failed'],
      });
    }
  }

  const inProgressByKey = new Map();
  for (const item of currentCourses) {
    if (!item?.code) continue;
    const key = codeKey(item.code);
    if (!passedByKey.has(key)) {
      inProgressByKey.set(key, {
        courseId: item.courseId ? String(item.courseId) : null,
        code: item.code,
        name: item.name || item.code,
        creditHours: Number(item.creditHours) || 0,
        term: item.term || '',
      });
    }
  }

  const failedByKey = new Map(failedAttemptByKey);
  const unattendedByKey = new Map();

  for (const candidate of mandatoryCandidates) {
    if (!candidate?.code) continue;
    const key = codeKey(candidate.code);
    if (passedByKey.has(key)) continue;

    const reasons = candidate.mandatoryReasons || [];
    if (reasons.includes('failed')) {
      const existing = failedByKey.get(key);
      failedByKey.set(key, {
        courseId: candidate._id ? String(candidate._id) : existing?.courseId ?? null,
        code: candidate.code,
        name: candidate.name || candidate.code,
        creditHours: Number(candidate.creditHours) || existing?.creditHours || 0,
        latestGrade: existing?.latestGrade ?? 'F',
        mandatoryReasons: reasons,
      });
    }
    if (reasons.includes('unattended')) {
      unattendedByKey.set(key, {
        courseId: candidate._id ? String(candidate._id) : null,
        code: candidate.code,
        name: candidate.name || candidate.code,
        creditHours: Number(candidate.creditHours) || 0,
        mandatoryReasons: reasons,
      });
    }
  }

  const approvedRemovalIds = new Set((profile?.approvedMandatoryCourseRemovals || []).map(String));
  const curriculumCourses = (majorCourses || []).filter((course) => courseBelongsToMajor(course, profile?.major));

  const remainingCourses = [];
  let totalCurriculumHours = 0;

  for (const course of curriculumCourses) {
    if (!course?.code) continue;
    const hours = Number(course.creditHours) || 0;
    const isRemoved = course._id && approvedRemovalIds.has(String(course._id));
    if (!isRemoved) totalCurriculumHours += hours;

    const key = codeKey(course.code);
    if (isRemoved || passedByKey.has(key) || inProgressByKey.has(key)) continue;

    remainingCourses.push({
      courseId: course._id ? String(course._id) : null,
      code: course.code,
      name: course.name || course.code,
      creditHours: hours,
      courseType: course.courseType || 'core',
      recommendedSemester: resolveCourseSemester(course, profile?.major),
      offeringSeasons: offeringSeasonsForCourse(course),
      prerequisites: [...(course.prerequisites || [])],
      failed: failedByKey.has(key),
      unattended: unattendedByKey.has(key),
    });
  }

  const completedCourses = [...passedByKey.values()];
  const completedHours = completedCourses.reduce((sum, c) => sum + (Number(c.creditHours) || 0), 0);
  const creditAllowance = calculateCreditAllowance(profile);

  return {
    student: {
      id: user?._id ? String(user._id) : String(profile?.user ?? ''),
      profileId: profile?._id ? String(profile._id) : '',
      studentId: profile?.studentId ?? '',
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      major: profile?.major ?? '',
      faculty: profile?.faculty ?? '',
      advisor: profile?.advisor ?? null,
    },
    completedCourses,
    inProgressCourses: [...inProgressByKey.values()],
    failedCourses: [...failedByKey.values()],
    unattendedCourses: [...unattendedByKey.values()],
    remainingCourses,
    completedHours,
    totalCurriculumHours,
    gpa: profile?.gpa ?? null,
    standing: profile?.academicStanding ?? 'Good Standing',
    isProbation: isProbationStudent(profile),
    consecutiveProbationSemesters: Number(profile?.consecutiveProbationSemesters) || 0,
    currentSemester: Number(profile?.currentSemester) || 1,
    creditAllowance,
    results,
  };
}

/**
 * Returns a student's completed, in-progress, failed, unattended, and remaining courses,
 * along with completed hours, GPA, academic standing, and current semester.
 */
export async function getStudentProgress(studentId) {
  const profile = await resolveStudentProfile(studentId);
  const userId = String(profile.user._id);

  const [results, currentEnrollments, processedSchedule, majorCourses, mandatoryData] = await Promise.all([
    loadCompletedResults(userId),
    Enrollment.find({ student: userId, status: 'registered' })
      .populate('course', 'code name creditHours')
      .populate('term', 'season academicYear')
      .lean(),
    findProcessedScheduleForStudent(userId),
    Course.find({}).select(COURSE_SELECT).sort({ recommendedSemester: 1, code: 1 }).lean(),
    profile.user.role === 'advising-student'
      ? getMandatoryCourseCandidates(String(profile._id)).catch(() => ({ mandatoryCourseCandidates: [] }))
      : Promise.resolve({ mandatoryCourseCandidates: [] }),
  ]);

  const currentCourses = [];
  const seenCurrent = new Set();

  if (processedSchedule) {
    for (const course of processedSchedule.courses || []) {
      const key = codeKey(course.courseCode);
      if (!key || seenCurrent.has(key)) continue;
      seenCurrent.add(key);
      currentCourses.push({
        code: course.courseCode,
        name: course.courseName || course.courseCode,
        creditHours: Number(course.creditHours) || 0,
        term: processedSchedule.term
          ? `${processedSchedule.term.season} ${processedSchedule.term.academicYear}`
          : '',
      });
    }
  }

  for (const enrollment of currentEnrollments) {
    if (!enrollment.course || !enrollment.term) continue;
    const key = codeKey(enrollment.course.code);
    if (seenCurrent.has(key)) continue;
    seenCurrent.add(key);
    currentCourses.push({
      courseId: String(enrollment.course._id),
      code: enrollment.course.code,
      name: enrollment.course.name,
      creditHours: Number(enrollment.course.creditHours) || 0,
      term: `${enrollment.term.season} ${enrollment.term.academicYear}`,
    });
  }

  return computeStudentProgressFromData({
    profile,
    user: profile.user,
    results,
    currentCourses,
    mandatoryCandidates: mandatoryData.mandatoryCourseCandidates || [],
    majorCourses,
  });
}

/**
 * Builds the directed prerequisite graph (prerequisite -> course) for a major.
 * Detects cycles and missing prerequisite codes and reports them in `dataWarnings`.
 */
export async function buildCourseGraph(major = null) {
  const courses = await Course.find({})
    .select(COURSE_SELECT)
    .sort({ recommendedSemester: 1, code: 1 })
    .lean();
  return buildCourseGraphFromCourses(courses, major);
}

/**
 * Pure computation of course statuses on a major graph for a given student progress + term.
 * Reuses `isEligibleCourse` from mandatoryCourseSelectionService.
 */
export function computeCourseStatusesFromData({ graph, progress, profile, term }) {
  const passedLookup = new Set();
  const completedByKey = new Map();
  for (const item of progress.completedCourses) {
    const key = codeKey(item.code);
    passedLookup.add(key);
    if (item.courseId) passedLookup.add(String(item.courseId));
    completedByKey.set(key, item);
  }

  const inProgressSet = new Set(progress.inProgressCourses.map((item) => codeKey(item.code)));
  const failedSet = new Set(progress.failedCourses.map((item) => codeKey(item.code)));
  const removedSet = new Set((profile?.approvedMandatoryCourseRemovals || []).map(String));

  // Build lookup so missing prerequisites always display clean course codes.
  const codeByRef = new Map();
  for (const node of graph.nodes) {
    if (node.id) codeByRef.set(node.id, node.code);
    codeByRef.set(node.codeKey, node.code);
    codeByRef.set(compactKey(node.code), node.code);
  }

  const courses = graph.nodes.map((node) => {
    const key = node.codeKey;
    const courseForEligibility = {
      _id: node.id,
      code: node.code,
      major: node.major,
      recommendedSemester: node.semester,
      additionalCohorts: node.additionalCohorts,
      offeringSeasons: node.offeringSeasons,
      prerequisites: node.prerequisites,
    };

    const isRemoved = node.id && removedSet.has(node.id);

    let status;
    let grade = null;
    let missingPrereqs = [];
    let eligibleThisSemester = false;

    if (completedByKey.has(key)) {
      status = 'completed';
      grade = completedByKey.get(key).grade || null;
    } else if (inProgressSet.has(key)) {
      status = 'in_progress';
    } else if (failedSet.has(key)) {
      status = 'failed';
      eligibleThisSemester = isEligibleCourse(
        courseForEligibility,
        profile,
        term,
        passedLookup,
      );
    } else {
      missingPrereqs = node.rawPrerequisites
        .map((ref) => {
          const refStr = String(ref ?? '').trim();
          if (!refStr) return null;
          const resolvedCode =
            codeByRef.get(refStr) ||
            codeByRef.get(codeKey(refStr)) ||
            codeByRef.get(compactKey(refStr)) ||
            refStr;
          if (resolvedCode === node.code) return null;
          const met =
            passedLookup.has(refStr) ||
            passedLookup.has(codeKey(resolvedCode));
          return met ? null : resolvedCode;
        })
        .filter(Boolean);

      if (missingPrereqs.length > 0) {
        status = 'locked';
      } else {
        // Reuse existing eligible-course predicate for season + progression checks.
        const availableRegardlessOfSemester = isEligibleCourse(
          courseForEligibility,
          { ...profile, currentSemester: 10 },
          term,
          passedLookup,
        );
        eligibleThisSemester = isEligibleCourse(
          courseForEligibility,
          profile,
          term,
          passedLookup,
        );
        status = availableRegardlessOfSemester ? 'available' : 'not_offered_this_season';
      }
    }

    return {
      courseId: node.id,
      code: node.code,
      name: node.name,
      creditHours: node.creditHours,
      courseType: node.courseType,
      semester: node.semester,
      offeringSeasons: node.offeringSeasons,
      prerequisites: node.prerequisites,
      status,
      grade,
      missingPrereqs: [...new Set(missingPrereqs)],
      eligibleThisSemester,
      approvedRemoval: Boolean(isRemoved),
    };
  });

  return {
    term: {
      id: term?._id ? String(term._id) : null,
      season: term?.season ?? '',
      academicYear: term?.academicYear ?? '',
    },
    courses,
    byCode: new Map(courses.map((c) => [c.code, c])),
    dataWarnings: graph.dataWarnings,
  };
}

/**
 * Returns each course for the student's major annotated with one of:
 * completed, in_progress, failed, available, locked (with missingPrereqs), not_offered_this_season.
 */
export async function getCourseStatuses(studentId, { termId = null } = {}) {
  const [profile, progress, term] = await Promise.all([
    resolveStudentProfile(studentId),
    getStudentProgress(studentId),
    resolveRelevantTerm(termId),
  ]);
  const graph = await buildCourseGraph(profile.major);
  return computeCourseStatusesFromData({ graph, progress, profile, term });
}

/**
 * Returns the courses directly and transitively unlocked by `courseCode`.
 */
export async function getUnlocks(courseCode, major = null) {
  const graph = await buildCourseGraph(major);
  return getUnlocksFromGraph(graph, courseCode);
}

/**
 * Returns the longest prerequisite chain among a student's remaining courses and
 * the minimum number of terms still required, taking offering seasons into account.
 */
export async function criticalPath(studentId, { termId = null } = {}) {
  const [profile, progress, startTerm] = await Promise.all([
    resolveStudentProfile(studentId),
    getStudentProgress(studentId),
    resolveRelevantTerm(termId),
  ]);
  const graph = await buildCourseGraph(profile.major);
  const remainingCodes = progress.remainingCourses.map((c) => c.code);
  const inProgressCodes = progress.inProgressCourses.map((c) => c.code);
  const result = computeCriticalPath({
    graph,
    remainingCodes,
    inProgressCodes,
    startTerm,
  });
  return {
    ...result,
    dataWarnings: [...graph.dataWarnings, ...result.warnings],
  };
}

export const gradeScale = Object.freeze({
  DEFAULT_GERMAN_GRADE_SCALE,
  PASSING_MAX_POINT,
  FAIL_POINT,
  PROBATION_MIN_GPA,
  REPEATED_COURSE_RULE,
  loadGradeScaleConfig,
  getGradePoints,
  isPassingPoint,
  letterToGradePoint,
  percentageToGradePoint,
  gradeToPoint,
  snapToGradeScale,
  applyRepeatedCourseRule,
});

export {
  buildCourseGraphFromCourses,
  computeCriticalPath,
  getUnlocksFromGraph,
  User,
};
