import Enrollment from '../models/Enrollment.js';

export const SEASONS_ORDER = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

// GUC failing letter grades: F (fail) and FA (failed due to absence).
const FAILING_GRADES = new Set(['F', 'FA']);
export const isFailingGrade = (grade) => FAILING_GRADES.has(String(grade || '').trim().toUpperCase());

/**
 * Builds a structured transcript for a student and academic year.
 * Returns completed enrollments grouped by season in exact order:
 * Winter, Spring, Summer, First Makeup, Second Makeup.
 * Seasons with no results are omitted.
 *
 * @param {string} studentId - The student's User _id
 * @param {string} academicYear - The academic year (e.g. "2025/2026")
 * @returns {Promise<Array<{ season: string, courses: Array<{ code: string, name: string, creditHours: number, grade: string }> }>>}
 */
export async function buildTranscript(studentId, academicYear) {
  const completedEnrollments = (
    await Enrollment.find({ student: studentId, status: 'completed' })
      .populate('course', 'code name creditHours')
      .populate('term', 'season academicYear')
  ).filter((e) => e.course && e.term && e.term.academicYear === academicYear);

  const seasonGroups = [];

  for (const season of SEASONS_ORDER) {
    const seasonEnrollments = completedEnrollments.filter((e) => e.term.season === season);
    if (seasonEnrollments.length > 0) {
      seasonGroups.push({
        season,
        courses: seasonEnrollments.map((e) => ({
          code: e.course.code,
          name: e.course.name,
          creditHours: e.course.creditHours,
          grade: e.grade || '',
        })),
      });
    }
  }

  return seasonGroups;
}

