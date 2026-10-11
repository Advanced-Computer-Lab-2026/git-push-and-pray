import StudentProfile from '../models/StudentProfile.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { canViewStudent } from '../utils/access.js';
import { isFailingGrade } from '../utils/transcript.js';
import { hydratePrerequisites } from '../services/courseCatalogService.js';
import { findProcessedScheduleForStudent } from '../services/scheduleReadService.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import User from '../models/User.js';
import mongoose from 'mongoose';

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

    // Step 3: all of this student's enrollments, with course and term details.
    // The filter drops any row whose course or term is missing, so broken references don't crash the page.
    const enrollments = (
      await Enrollment.find({ student: studentId })
        .populate('course', 'code name creditHours')
        .populate('term', 'season academicYear')
    ).filter((e) => e.course && e.term);

    const completedEnrollments = enrollments.filter((e) => e.status === 'completed');
    const currentEnrollments = enrollments.filter((e) => e.status === 'registered');
    const passedEnrollments = completedEnrollments.filter((e) => !isFailingGrade(e.grade));

    const toRow = (e) => ({
      code: e.course.code,
      name: e.course.name,
      creditHours: e.course.creditHours,
      grade: e.grade || '',
      term: `${e.term.season} ${e.term.academicYear}`,
    });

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
    const processedCourseCodes = new Set(
      processedCurrentCourses.map((course) => String(course.code).trim().toUpperCase())
    );
    const currentCourses = processedSchedule
      ? [
          ...processedCurrentCourses,
          ...currentEnrollments
            .filter((e) => !processedCourseCodes.has(String(e.course.code).trim().toUpperCase()))
            .map(toRow),
        ]
      : [];

    // Only passed courses earn credit hours.
    const completedHours = passedEnrollments.reduce(
      (sum, e) => sum + (e.course.creditHours || 0),
      0
    );

    // Step 4: remaining = courses of the student's major (or common 'All' courses) that are neither
    // passed nor currently registered. Failed courses stay remaining until they are passed.
    const doneCourseIds = [...passedEnrollments, ...currentEnrollments].map((e) => e.course._id);
    const remainingCourses = await hydratePrerequisites(
      await Course.find({
        _id: { $nin: doneCourseIds },
        $or: [
          { major: { $in: [profile.major, 'All'] } },
          { 'additionalCohorts.major': profile.major },
        ],
      })
        .sort({ recommendedSemester: 1, code: 1 })
        .lean()
    );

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
        completed: completedEnrollments.map(toRow),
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
