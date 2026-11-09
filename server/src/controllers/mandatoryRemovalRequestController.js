import { success } from '../utils/apiResponse.js';
import { createRemovalRequest, listRemovalRequests } from '../services/mandatoryRemovalRequestService.js';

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
