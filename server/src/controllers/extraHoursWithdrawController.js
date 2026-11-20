import {
  createSamplePendingExtraHoursRequest,
  listAdvisorExtraHoursRequests,
  withdrawExtraHoursRequest,
} from '../services/extraHoursWithdrawService.js';
import { success } from '../utils/apiResponse.js';

// Req 96: Advisor withdraws an extra-hours request before Coordinator approval.
const actorId = (req) => req.user?._id || req.user?.id || req.user?.userId;

export async function getAdvisorRequests(req, res, next) {
  try {
    const requests = await listAdvisorExtraHoursRequests(actorId(req));
    return success(res, { requests }, 'Advisor extra-hours requests retrieved.');
  } catch (error) {
    return next(error);
  }
}

export async function withdrawRequest(req, res, next) {
  try {
    const request = await withdrawExtraHoursRequest(actorId(req), req.params.id);
    return success(
      res,
      { request },
      'Extra-hours request withdrawn before Coordinator approval.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function createSamplePendingRequest(req, res, next) {
  try {
    const request = await createSamplePendingExtraHoursRequest(actorId(req));
    return success(
      res,
      { request },
      'Sample pending extra-hours request created.',
      201,
    );
  } catch (error) {
    return next(error);
  }
}
