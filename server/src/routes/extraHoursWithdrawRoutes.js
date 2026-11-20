import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  createSamplePendingRequest,
  getAdvisorRequests,
  withdrawRequest,
} from '../controllers/extraHoursWithdrawController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 96: Advisor withdraws an extra-hours request before Coordinator approval.
// An approved, rejected, paid or deferred request cannot be withdrawn.
router.get('/advisor', requireAuth, allowRoles(ROLES.ADVISOR), getAdvisorRequests);
router.post('/advisor/sample-pending', requireAuth, allowRoles(ROLES.ADVISOR), createSamplePendingRequest);
router.post('/:id/withdraw', requireAuth, allowRoles(ROLES.ADVISOR), withdrawRequest);

export default router;
