import { Router } from 'express';
import {
  createSlotChangeRequest,
  decideSlotChangeRequestForStaff,
  getSlotChangeAlternativesForStaff,
  getSlotChangeRequestDetailsForStaff,
  listMySlotChangeRequests,
  listSlotChangeRequestsForStaff,
  withdrawSlotChangeRequest,
} from '../services/slotChangeRequestService.js';
import { errorResponse, success } from '../utils/apiResponse.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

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

// Reqs 43, 44, 45: Advisor sees assigned advising students, Coordinator sees all, with search and filters.
router.get('/', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, listSlotChangeRequestsForStaff(req.user, req.query), 'Slot-change requests retrieved.', 'Failed to retrieve slot-change requests.'),
);

// Req 46: view and select an advising-student slot-change request to open its details.
router.get('/:id', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, getSlotChangeRequestDetailsForStaff(req.user, req.params.id), 'Slot-change request details retrieved.', 'Failed to retrieve slot-change request details.'),
);

// Req 47: compare the student's current slot with available alternatives, remaining seats and timetable clashes.
router.get('/:id/alternatives', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, getSlotChangeAlternativesForStaff(req.user, req.params.id), 'Slot-change alternatives retrieved.', 'Failed to retrieve slot alternatives.'),
);

// Req 48: approve or reject an advising-student slot-change request with an optional response note.
router.post('/:id/decision', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, decideSlotChangeRequestForStaff(req.user, req.params.id, req.body), 'Slot-change request decision saved.', 'Failed to save slot-change request decision.'),
);
router.patch('/:id/decision', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, decideSlotChangeRequestForStaff(req.user, req.params.id, req.body), 'Slot-change request decision saved.', 'Failed to save slot-change request decision.'),
);
router.post('/:id/approve', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(
    res,
    decideSlotChangeRequestForStaff(req.user, req.params.id, { ...req.body, decision: 'approve' }),
    'Slot-change request approved.',
    'Failed to approve slot-change request.',
  ),
);
router.post('/:id/reject', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(
    res,
    decideSlotChangeRequestForStaff(req.user, req.params.id, { ...req.body, decision: 'reject' }),
    'Slot-change request rejected.',
    'Failed to reject slot-change request.',
  ),
);

export default router;
