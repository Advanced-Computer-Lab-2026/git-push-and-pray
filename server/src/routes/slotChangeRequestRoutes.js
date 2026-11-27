import { Router } from 'express';
import {
  createSlotChangeRequest,
  listMySlotChangeRequests,
  listSlotChangeRequestsForStaff,
  withdrawSlotChangeRequest,
} from '../services/slotChangeRequestService.js';
import { errorResponse, success } from '../utils/apiResponse.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';
import { decideSlotChange, reviewSlotChange } from '../services/staffSlotChangeService.js';

const router = Router();

const viewerId = (req) => req.user?.id || req.user?._id;

const handle = (res, action, okMessage, fallbackMessage) =>
  action
    .then((data) => success(res, data, okMessage))
    .catch((error) => {
      if (res.headersSent) return undefined;
      const status = error.statusCode || 500;
      return errorResponse(res, error.message || fallbackMessage, status, error.data);
    });

router.use(requireAuth);

// Req 40 create / Req 41 list my requests (advising students only).
router
  .route('/me')
  .post(allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    handle(res, createSlotChangeRequest(viewerId(req), req.body), 'Slot-change request submitted.', 'Failed to submit the slot-change request.'),
  )
  .get(allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    handle(res, listMySlotChangeRequests(viewerId(req)), 'Slot-change requests retrieved.', 'Failed to retrieve your slot-change requests.'),
  );

// Req 42: withdraw an own pending request.
router.post('/me/:id/withdraw', allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
  handle(res, withdrawSlotChangeRequest(viewerId(req), req.params.id), 'Slot-change request withdrawn.', 'Failed to withdraw the request.'),
);

// Req 43: Advisor sees assigned advising students, Coordinator sees all.
router.get('/', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, listSlotChangeRequestsForStaff(req.user), 'Slot-change requests retrieved.', 'Failed to retrieve slot-change requests.'),
);

router.get('/:id', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, reviewSlotChange(req.user, req.params.id), 'Slot-change request retrieved.', 'Failed to open the request.'),
);

router.post('/:id/decision', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, decideSlotChange(req.user, req.params.id, req.body), 'Slot-change response recorded.', 'Failed to save the response.'),
);

export default router;
