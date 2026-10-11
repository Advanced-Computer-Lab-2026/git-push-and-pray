import StudentProfile from '../models/StudentProfile.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { canViewStudent } from '../utils/access.js';
import { loadCompletedResults } from '../utils/transcript.js';
import { hydratePrerequisites } from '../services/courseCatalogService.js';
import { findProcessedScheduleForStudent } from '../services/scheduleReadService.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import User from '../models/User.js';
import mongoose from 'mongoose';

const codeKey = (code) => String(code ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

// Req 54: a student's academic history.
// studentId is the student's User _id (the same id stored in the Student profile's "user" field).
export async function getAcademicHistory(req, res) {
  try {
    const { studentId } = req.params;
    if (!mongoose.isValidObjectId(studentId)) return errorResponse(res, 'Student not found.', 404);

    const targetUser = await User.findById(studentId).select('role fullName');
    if (!targetUser) return errorResponse(res, 'Student not found.', 404);

    if (!canViewStudent(req.user, targetUser)) {
      return errorResponse(res, 'You are not allowed to view this student\'s academic history.', 403);
    }

    // Step 2: the profile holds the major, GPA, current semester and advisor.
    const profile = await StudentProfile.findOne({ user: studentId }).populate('advisor', 'fullName email');
    if (!profile) return errorResponse(res, 'Student profile not found.', 404);

    // Step 3: graded results (completed enrollments and regular/makeup course records)
    // and the courses the student is registered in now.
    const results = await loadCompletedResults(studentId);
    const currentEnrollments = (
      await Enrollment.find({ student: studentId, status: 'registered' })
        .populate('course', 'code name creditHours')
        .populate('term', 'season academicYear')
    ).filter((e) => e.course && e.term);

    // Current courses come from the processed schedule plus any registered enrollment it does
    // not already list. Registered enrollments used to be dropped when no processed schedule existed.
    const processedSchedule = await findProcessedScheduleForStudent(studentId);
    const processedCurrentCourses = processedSchedule
      ? (Array.isArray(processedSchedule.courses) ? processedSchedule.courses : []).map((course) => ({
          code: course.courseCode,
          name: course.courseName,
          creditHours: course.creditHours,
          grade: '',
          term: `${processedSchedule.term.season} ${processedSchedule.term.academicYear}`,
        }))
      : [];
    const currentCodes = new Set(processedCurrentCourses.map((course) => codeKey(course.code)));
    const currentCourses = [
      ...processedCurrentCourses,
      ...currentEnrollments
        .filter((e) => !currentCodes.has(codeKey(e.course.code)))
        .map((e) => ({
          code: e.course.code,
          name: e.course.name,
          creditHours: e.course.creditHours,
          grade: '',
          term: `${e.term.season} ${e.term.academicYear}`,
        })),
    ];
    currentCourses.forEach((course) => currentCodes.add(codeKey(course.code)));

    // Only passed courses earn credit hours, once per course (a course failed and then
    // passed in a makeup counts once).
    const passedCourses = new Map();
    results.filter((r) => r.passed).forEach((r) => passedCourses.set(String(r.course._id), r.course));
    const completedHours = [...passedCourses.values()].reduce(
      (sum, course) => sum + (course.creditHours || 0),
      0
    );

    // Step 4: remaining = courses of the student's major (or common 'All' courses) that are neither
    // passed nor current. Failed courses stay remaining until they are passed.
    const remainingCourses = (
      await hydratePrerequisites(
        await Course.find({
          _id: { $nin: [...passedCourses.keys()] },
          $or: [
            { major: { $in: [profile.major, 'All'] } },
            { 'additionalCohorts.major': profile.major },
          ],
        })
          .sort({ recommendedSemester: 1, code: 1 })
          .lean()
      )
    ).filter((course) => !currentCodes.has(codeKey(course.code)));

    // Step 5: send the answer.
    return success(
      res,
      {
        studentId,
        studentNumber: profile.studentId,
        fullName: targetUser.fullName,
        advisor: profile.advisor,
        major: profile.major,
        gpa: profile.gpa,
        currentSemester: profile.currentSemester,
        completedHours,
        completed: results.map((r) => ({
          code: r.course.code,
          name: r.course.name,
          creditHours: r.course.creditHours,
          grade: r.grade,
          term: r.term,
        })),
        current: currentCourses,
        remaining: remainingCourses.map((c) => ({
          code: c.code,
          name: c.name,
          creditHours: c.creditHours,
          recommendedSemester: c.recommendedSemester,
          prerequisites: c.prerequisites.map((p) => ({ code: p.code, name: p.name })),
          offeringSeasons: c.offeringSeasons?.length ? c.offeringSeasons : [c.offeringSeason].filter(Boolean),
        })),
      },
      'Academic history retrieved.'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve academic history.', 500);
  }
}
