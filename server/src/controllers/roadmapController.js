import { ROLES } from '../constants/roles.js';
import { resolveStudentProfile } from '../services/academicProgress/index.js';
import { getRoadmapForStudent } from '../services/roadmapService.js';
import { canViewStudent } from '../utils/access.js';
import { errorResponse, success } from '../utils/apiResponse.js';

export async function getMyRoadmap(req, res, next) {
  try {
    const userId = String(req.user.id || req.user._id || '');
    const roadmap = await getRoadmapForStudent(userId, { termId: req.query.termId || null });
    return success(res, roadmap);
  } catch (error) {
    return next(error);
  }
}

export async function getStudentRoadmap(req, res, next) {
  try {
    const requestedId = String(req.params.studentId || '').trim();
    const viewerId = String(req.user.id || req.user._id || '');

    // Advising students may only view their own roadmap; reject other IDs before lookup.
    if (req.user.role === ROLES.ADVISING_STUDENT && requestedId !== viewerId) {
      return errorResponse(res, 'You may only view your own degree roadmap.', 403);
    }

    const profile = await resolveStudentProfile(requestedId);
    if (!canViewStudent(req.user, profile.user)) {
      return errorResponse(res, 'You are not allowed to view this student\'s degree roadmap.', 403);
    }

    const roadmap = await getRoadmapForStudent(String(profile.user._id), {
      termId: req.query.termId || null,
    });
    return success(res, roadmap);
  } catch (error) {
    return next(error);
  }
}
