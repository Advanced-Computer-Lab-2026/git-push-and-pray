import { errorResponse, success } from '../utils/apiResponse.js';
import {
  completeSwapRequest,
  createSwapRequest,
  listMySwapRequests,
  listOpenSwapRequestsForViewer,
  withdrawSwapRequest,
} from '../services/swapRequestService.js';

const studentIdOf = (req) => req.user?.id || req.user?._id;

const handle = (res, action, okMessage, fallbackMessage) =>
  action
    .then((data) => success(res, data, okMessage))
    .catch((error) => {
      if (res.headersSent) return undefined;
      const status = error.statusCode || 500;
      return errorResponse(res, error.message || fallbackMessage, status, error.data);
    });

// Req 35: submit a whole-schedule swap request with the desired group numbers.
export function submitSwapRequest(req, res) {
  return handle(
    res,
    createSwapRequest(studentIdOf(req), { desiredGroups: req.body?.desiredGroups }),
    'Swap request submitted.',
    'Failed to submit the swap request.',
  );
}

// Req 38: the student's own swap requests with group details and statuses.
export function getMySwapRequests(req, res) {
  return handle(
    res,
    listMySwapRequests(studentIdOf(req)),
    'Swap requests retrieved.',
    'Failed to retrieve your swap requests.',
  );
}

// Req 39: withdraw an own open request.
export function withdrawMySwapRequest(req, res) {
  return handle(
    res,
    withdrawSwapRequest(studentIdOf(req), req.params.id),
    'Swap request withdrawn.',
    'Failed to withdraw the swap request.',
  );
}

// Req 36: open requests the viewer is eligible to complete (requester anonymous).
export function getOpenSwapRequests(req, res) {
  return handle(
    res,
    listOpenSwapRequestsForViewer(studentIdOf(req)),
    'Open swap requests retrieved.',
    'Failed to retrieve open swap requests.',
  );
}

// Req 37: complete an eligible open request (first valid completion wins).
export function completeSwap(req, res) {
  return handle(
    res,
    completeSwapRequest(studentIdOf(req), req.params.id),
    'Swap completed.',
    'Failed to complete the swap.',
  );
}
