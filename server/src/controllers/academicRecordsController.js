import StudentProfile from '../models/StudentProfile.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { canViewStudent } from '../utils/access.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import User from '../models/User.js';

// Req 54: a student's academic history.
// studentId is the student's User _id (the same id stored in the Student profile's "user" field).
export async function getAcademicHistory(req, res) {
  try {
    const { studentId } = req.params;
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

    const toRow = (e) => ({
      code: e.course.code,
      name: e.course.name,
      creditHours: e.course.creditHours,
      grade: e.grade || '',
      term: `${e.term.season} ${e.term.academicYear}`,
    });

    const completedHours = completedEnrollments.reduce(
      (sum, e) => sum + (e.course.creditHours || 0),
      0
    );

    // Step 4: remaining = courses in the student's major (or 'All') that the student hasn't taken or registered for.
    const takenCourseIds = enrollments.map((e) => e.course._id);
    const remainingCourses = await Course.find({
      _id: { $nin: takenCourseIds },
      major: { $in: [profile.major, 'All'] },
    })
      .populate('prerequisites', 'code name')
      .sort({ recommendedSemester: 1, code: 1 });

    // Step 5: send the answer.
    return success(
      res,
      {
        studentId,
        advisor: profile.advisor,
        major: profile.major,
        gpa: profile.gpa,
        currentSemester: profile.currentSemester,
        completedHours,
        completed: completedEnrollments.map(toRow),
        current: currentEnrollments.map(toRow),
        remaining: remainingCourses.map((c) => ({
          code: c.code,
          name: c.name,
          creditHours: c.creditHours,
          prerequisites: c.prerequisites,
          offeringSeasons: c.offeringSeasons,
        })),
      },
      'Academic history retrieved.'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve academic history.', 500);
  }
}