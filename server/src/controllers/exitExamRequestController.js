// Requirements 108-109: HTTP layer over exitExamRequestService.
import { success } from '../utils/apiResponse.js';
import {
  approveExitExamRequest,
  createExitExamRequest,
  listAllExitExamRequestsForCoordinator,
  listMyExitExamRequests,
  rejectExitExamRequest,
} from '../services/exitExamRequestService.js';

export async function create(req, res, next) {
  try {
    const advisorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await createExitExamRequest(advisorId, req.params.studentId, req.body);
    return success(res, data, 'Exit-exam request submitted. It is now pending.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function listMine(req, res, next) {
  try {
    const data = await listMyExitExamRequests(String(req.user?._id ?? req.user?.id ?? ''));
    return success(res, data, 'Exit-exam requests retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function listAll(req, res, next) {
  try {
    const data = await listAllExitExamRequestsForCoordinator(req.query);
    return success(res, data, 'Exit-exam requests retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function approve(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await approveExitExamRequest(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Exit-exam request approved. The course can be represented by an exit exam in the graduation plan.');
  } catch (error) {
    return next(error);
  }
}

export async function reject(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await rejectExitExamRequest(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Exit-exam request rejected. The course must be placed in a valid term before the plan is submitted.');
  } catch (error) {
    return next(error);
  }
}
