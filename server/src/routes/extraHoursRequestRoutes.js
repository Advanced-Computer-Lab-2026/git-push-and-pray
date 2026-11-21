import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  approveRequest,
  createRequest,
  getEligibility,
  getMyApproved,
  getRequestDetails,
  listCoordinatorRequests,
  listMyApproved,
  rejectRequest,
  submitDecision,
} from '../controllers/extraHoursRequestController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 84, 85, 86: Coordinator views, searches (by studentId), and filters extra-hours requests
router.get(
  '/',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  listCoordinatorRequests,
);
router.get(
  '/coordinator',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  listCoordinatorRequests,
);

// Req 88: the Advising Student views their own Coordinator-approved extra-hours requests.
router.get('/approved', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), listMyApproved);
router.get('/approved/:id', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), getMyApproved);

// Req 83: Advisor checks extra-hours eligibility for an advising student
router.get(
  '/students/:studentId/eligibility',
  requireAuth,
  allowRoles(ROLES.ADVISOR),
  getEligibility,
);
router.get(
  '/eligibility/:studentId',
  requireAuth,
  allowRoles(ROLES.ADVISOR),
  getEligibility,
);

// Req 83: Advisor requests extra credit hours for an advising student
router.post(
  '/students/:studentId',
  requireAuth,
  allowRoles(ROLES.ADVISOR),
  createRequest,
);
router.post(
  '/',
  requireAuth,
  allowRoles(ROLES.ADVISOR),
  createRequest,
);

// Req 87: Coordinator approves or rejects an extra-hours request with a response note
router.patch(
  '/:id/decision',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  submitDecision,
);
router.put(
  '/:id/decision',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  submitDecision,
);
router.post(
  '/:id/decision',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  submitDecision,
);
router.post(
  '/:id/approve',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  approveRequest,
);
router.post(
  '/:id/reject',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  rejectRequest,
);

// Req 83 / Req 84: View request details by ID
router.get(
  '/requests/:id',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  getRequestDetails,
);
router.get(
  '/:id',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  getRequestDetails,
);

export default router;
