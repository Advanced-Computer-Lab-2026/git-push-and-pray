import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';

/**
 * Standard credit-hour allowances per semester (Req 63):
 * - Semesters 1–4 (specified for 3–4, lower semesters share 34): 34 hours
 * - Semesters 5–6: 30 hours
 * - Semester 7: 28 hours
 * - Semester 8+: 24 hours
 *
 * Probation students with GPA >= 3.70 receive 25% less hours, rounded up.
 */
export function getStandardAllowanceForSemester(currentSemester) {
  const semester = Number(currentSemester);
  if (!Number.isFinite(semester) || semester <= 4) return 34;
  if (semester <= 6) return 30;
  if (semester === 7) return 28;
  return 24;
}

export function isProbationReducedStudent(profile) {
  if (!profile) return false;
  const standing = String(profile.academicStanding || '').trim().toLowerCase();
  const gpa = profile.gpa;
  if (!standing.includes('probation')) return false;
  if (gpa === null || gpa === undefined || gpa === '') return false;
  const numericGpa = Number(gpa);
  return Number.isFinite(numericGpa) && numericGpa >= 3.7;
}

export function calculateCreditAllowance(profile, { approvedExtraHours = 0 } = {}) {
  const baseAllowance = getStandardAllowanceForSemester(profile?.currentSemester);
  const probationReduced = isProbationReducedStudent(profile);
  const standardAllowance = probationReduced ? Math.ceil(baseAllowance * 0.75) : baseAllowance;
  const extraHours = Math.max(0, Number(approvedExtraHours) || 0);
  const maxAllowedHours = standardAllowance + extraHours;

  return {
    semester: Number(profile?.currentSemester) || null,
    gpa: profile?.gpa ?? null,
    academicStanding: profile?.academicStanding || 'Good Standing',
    isProbationReduced: probationReduced,
    baseAllowance,
    standardAllowance,
    approvedExtraHours: extraHours,
    maxAllowedHours,
  };
}

/**
 * Defensively extracts Req 60 bachelor project hours/course from a schedule or profile
 * without breaking when Req 60 fields are null or absent.
 */
export async function extractBachelorProjectInfo(schedule, profile = null, countedCourseIds = new Set()) {
  const bpCourseRef = schedule?.bachelorProjectCourse ?? profile?.bachelorProjectCourse ?? null;
  const rawHours = Number(schedule?.bachelorProjectHours ?? profile?.bachelorProjectHours ?? 0) || 0;

  if (!bpCourseRef && rawHours <= 0) {
    return { course: null, creditHours: 0 };
  }

  let bpCourse = null;
  if (bpCourseRef && typeof bpCourseRef === 'object' && bpCourseRef.code) {
    bpCourse = bpCourseRef;
  } else if (bpCourseRef) {
    bpCourse = await Course.findById(bpCourseRef).select('code name creditHours courseType').lean();
  }

  const bpCourseId = bpCourse?._id ? String(bpCourse._id) : bpCourseRef ? String(bpCourseRef) : null;
  if (bpCourseId && countedCourseIds.has(bpCourseId)) {
    return { course: bpCourse, creditHours: 0, alreadyCountedInCourses: true };
  }

  const hours = rawHours > 0 ? rawHours : Number(bpCourse?.creditHours) || 0;
  return {
    course: bpCourse
      ? {
          id: String(bpCourse._id),
          code: bpCourse.code,
          name: bpCourse.name,
          creditHours: Number(bpCourse.creditHours) || hours,
        }
      : null,
    creditHours: hours,
  };
}

/**
 * Computes total selected credit hours for a Schedule document, deduplicating courses across
 * `entries` (via CourseOffering) and `mandatoryCourses`, plus any Req 60 bachelor project hours.
 */
export async function computeScheduleSelectedHours(schedule, profile = null) {
  if (!schedule) return 0;

  const offeringIds = (schedule.entries || []).map((entry) => entry.courseOffering).filter(Boolean);
  const offerings = offeringIds.length
    ? await CourseOffering.find({ _id: { $in: offeringIds } }).populate('course', 'code name creditHours').lean()
    : [];
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));

  const hoursByCourseId = new Map();
  const entryDirectCourseIds = [];

  for (const entry of schedule.entries || []) {
    const offering = entry.courseOffering ? offeringById.get(String(entry.courseOffering)) : null;
    if (offering?.course?._id) {
      hoursByCourseId.set(String(offering.course._id), Number(offering.course.creditHours) || 0);
    } else if (entry.course) {
      entryDirectCourseIds.push(entry.course);
    }
  }

  const extraCourseIds = [...(schedule.mandatoryCourses || []), ...entryDirectCourseIds]
    .map(String)
    .filter((id) => !hoursByCourseId.has(id));

  if (extraCourseIds.length > 0) {
    const extraCourses = await Course.find({ _id: { $in: extraCourseIds } }).select('creditHours').lean();
    for (const course of extraCourses) {
      hoursByCourseId.set(String(course._id), Number(course.creditHours) || 0);
    }
  }

  const courseHours = [...hoursByCourseId.values()].reduce((sum, value) => sum + value, 0);
  const countedIds = new Set(hoursByCourseId.keys());
  const bp = await extractBachelorProjectInfo(schedule, profile, countedIds);

  return courseHours + (bp.alreadyCountedInCourses ? 0 : bp.creditHours);
}

