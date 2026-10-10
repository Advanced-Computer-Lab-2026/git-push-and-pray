import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import Enrollment from '../models/Enrollment.js';
import { canViewStudent } from '../utils/access.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import { buildTranscript } from '../utils/transcript.js';

/**
 * Resolves viewer and checks access permission against the target student.
 */
async function checkTranscriptAccess(req, res, studentId) {
  if (!req.user) {
    return { error: errorResponse(res, 'Authentication required.', 401) };
  }

  const viewerId = req.user.id || req.user._id;
  let viewer = viewerId ? await User.findById(viewerId).select('role fullName') : null;
  if (!viewer && req.user.role) {
    viewer = req.user;
  }
  if (!viewer) {
    return { error: errorResponse(res, 'Logged-in user not found.', 401) };
  }

  const targetUser = await User.findById(studentId).select('role fullName');
  if (!targetUser) {
    return { error: errorResponse(res, 'Student not found.', 404) };
  }

  const targetProfile = await StudentProfile.findOne({ user: studentId });
  if (!targetProfile) {
    return { error: errorResponse(res, 'Student profile not found.', 404) };
  }

  if (!canViewStudent(viewer, targetUser)) {
    return { error: errorResponse(res, 'You are not allowed to view this student\'s transcript.', 403) };
  }

  return { viewer, targetUser, targetProfile };
}

/**
 * GET /students/:studentId/transcript-years
 * Returns a sorted list of distinct academicYear values for completed or registered enrollments.
 */
export async function getTranscriptYears(req, res) {
  try {
    const { studentId } = req.params;
    const access = await checkTranscriptAccess(req, res, studentId);
    if (access.error) return;

    const enrollments = (
      await Enrollment.find({
        student: studentId,
        status: { $in: ['completed', 'registered'] },
      }).populate('term', 'academicYear')
    ).filter((e) => e.term && e.term.academicYear);

    const yearsSet = new Set(enrollments.map((e) => e.term.academicYear));
    const sortedYears = Array.from(yearsSet).sort((a, b) => a.localeCompare(b));

    return success(res, sortedYears, 'Transcript years retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve transcript years.', 500);
  }
}

/**
 * GET /students/:studentId/transcript?year=2025/2026
 * Returns completed enrollments for that academic year grouped by season.
 */
export async function getTranscript(req, res) {
  try {
    const { studentId } = req.params;
    const { year } = req.query;

    if (!year) {
      return errorResponse(res, 'Academic year is required.', 400);
    }

    const access = await checkTranscriptAccess(req, res, studentId);
    if (access.error) return;

    const seasonGroups = await buildTranscript(studentId, year);
    if (!seasonGroups || seasonGroups.length === 0) {
      return errorResponse(res, 'No completed results found for this academic year.', 404);
    }

    return success(res, seasonGroups, 'Transcript retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve transcript.', 500);
  }
}

