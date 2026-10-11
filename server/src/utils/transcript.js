import Enrollment from '../models/Enrollment.js';
import StudentProfile from '../models/StudentProfile.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';

export const SEASONS_ORDER = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

// GUC failing letter grades: F (fail) and FA (failed due to absence).
const FAILING_GRADES = new Set(['F', 'FA']);
export const isFailingGrade = (grade) => FAILING_GRADES.has(String(grade || '').trim().toUpperCase());

// Course records store percentages; anything below 50% is a fail.
export const PASS_PERCENTAGE = 50;

// Makeup attempts are stored as course records on the regular term (Reqs 59-60).
const MAKEUP_SEASONS = { 'first-makeup': 'First Makeup', 'second-makeup': 'Second Makeup' };

const courseFields = 'code name creditHours';
const termFields = 'season academicYear';

/**
 * Every graded result of a student: completed enrollments plus graded course records
 * (regular, first-makeup and second-makeup attempts). A regular course record that
 * duplicates a completed enrollment of the same course and term is skipped.
 *
 * @param {string} studentId - The student's User _id
 * @returns {Promise<Array<{ course: object, academicYear: string, season: string, term: string, grade: string, passed: boolean }>>}
 */
export async function loadCompletedResults(studentId) {
  const enrollments = (
    await Enrollment.find({ student: studentId, status: 'completed' })
      .populate('course', courseFields)
      .populate('term', termFields)
      .lean()
  ).filter((e) => e.course && e.term);

  const profile = await StudentProfile.findOne({ user: studentId }).select('_id').lean();
  const records = profile
    ? (
        await CourseRecord.find({ student: profile._id, gradePercentage: { $ne: null } })
          .populate('course', courseFields)
          .populate('term', termFields)
          .lean()
      ).filter((r) => r.course && r.term)
    : [];

  const enrolled = new Set(enrollments.map((e) => `${e.course._id}:${e.term._id}`));
  const results = enrollments.map((e) => ({
    course: e.course,
    academicYear: e.term.academicYear,
    season: e.term.season,
    term: `${e.term.season} ${e.term.academicYear}`,
    grade: e.grade || '',
    passed: !isFailingGrade(e.grade),
  }));

  for (const record of records) {
    if (record.attemptType === 'regular' && enrolled.has(`${record.course._id}:${record.term._id}`)) continue;
    const season = MAKEUP_SEASONS[record.attemptType] || record.term.season;
    results.push({
      course: record.course,
      academicYear: record.term.academicYear,
      season,
      term: MAKEUP_SEASONS[record.attemptType]
        ? `${season} (${record.term.season}) ${record.term.academicYear}`
        : `${record.term.season} ${record.term.academicYear}`,
      grade: `${record.gradePercentage}%`,
      passed: record.gradePercentage >= PASS_PERCENTAGE,
    });
  }

  return results;
}

// Req 55: the academic years the student has results in, oldest first.
export async function listTranscriptYears(studentId) {
  const results = await loadCompletedResults(studentId);
  return [...new Set(results.map((result) => result.academicYear).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/**
 * Builds a structured transcript for a student and academic year.
 * Returns the year's results grouped by season in exact order:
 * Winter, Spring, Summer, First Makeup, Second Makeup.
 * Seasons with no results are omitted.
 *
 * @param {string} studentId - The student's User _id
 * @param {string} academicYear - The academic year (e.g. "2025/2026")
 * @returns {Promise<Array<{ season: string, courses: Array<{ code: string, name: string, creditHours: number, grade: string }> }>>}
 */
export async function buildTranscript(studentId, academicYear) {
  const results = (await loadCompletedResults(studentId)).filter((r) => r.academicYear === academicYear);

  const seasonGroups = [];

  for (const season of SEASONS_ORDER) {
    const seasonResults = results.filter((r) => r.season === season);
    if (seasonResults.length > 0) {
      seasonGroups.push({
        season,
        courses: seasonResults.map((r) => ({
          code: r.course.code,
          name: r.course.name,
          creditHours: r.course.creditHours,
          grade: r.grade,
        })),
      });
    }
  }

  return seasonGroups;
}
