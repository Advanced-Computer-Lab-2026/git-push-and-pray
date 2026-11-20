import { success } from '../utils/apiResponse.js';
import {
  approveRemovalRequest,
  createRemovalRequest,
  getRemovalRequestDetailsForCoordinator,
  listAllRemovalRequestsForCoordinator,
  listRemovalRequests,
  rejectRemovalRequest,
} from '../services/mandatoryRemovalRequestService.js';

export async function create(req, res, next) {
  try {
    const data = await createRemovalRequest(String(req.user?._id ?? req.user?.id ?? ''), req.params.id, req.body);
    return success(res, data, 'Removal request submitted. It is now pending.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function list(req, res, next) {
  try {
    return success(res, await listRemovalRequests(req.params.id), 'Removal requests retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function listAll(req, res, next) {
  try {
    const data = await listAllRemovalRequestsForCoordinator(req.query);
    return success(res, data, 'Mandatory-course removal requests retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function getOne(req, res, next) {
  try {
    const data = await getRemovalRequestDetailsForCoordinator(req.params.id);
    return success(res, data, 'Mandatory-course removal request retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function approve(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await approveRemovalRequest(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Mandatory-course removal request approved.');
  } catch (error) {
    return next(error);
  }
}

export async function reject(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await rejectRemovalRequest(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Mandatory-course removal request rejected.');
  } catch (error) {
    return next(error);
  }
}
