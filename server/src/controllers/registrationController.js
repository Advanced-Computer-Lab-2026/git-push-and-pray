// server/controllers/registrationController.js
import Enrollment from '../models/Enrollment.js';
import { canViewStudent } from '../utils/access.js';
import { success, errorResponse } from '../utils/apiResponse.js';

// Lists a student's registered courses. Each item includes enrollmentId, which Req 33 needs.
export async function getStudentRegistrations(req, res) {
  try {
    const { studentId } = req.params;

    if (!canViewStudent(req.user, studentId)) {
      return errorResponse(res, 'You can only view your own registrations.', 403);
    }

    const enrollments = await Enrollment.find({ student: studentId, status: 'registered' })
      .populate('course', 'code name creditHours')
      .populate('term', 'season academicYear');

    const list = enrollments
      .filter((e) => e.course && e.term)
      .map((e) => ({
        enrollmentId: e._id,
        code: e.course.code,
        name: e.course.name,
        creditHours: e.course.creditHours,
        term: `${e.term.season} ${e.term.academicYear}`,
        groupNumber: e.groupNumber,
      }));

    return success(res, list, 'Registered courses retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve registrations.', 500);
  }
}