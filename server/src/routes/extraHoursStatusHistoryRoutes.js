import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getExtraHoursStatusHistory } from '../controllers/extraHoursStatusHistoryController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 95: Advising Student, Advisor, or Coordinator views the status and decision history of an extra-hours request.
router.get(
  '/status-history',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR),
  getExtraHoursStatusHistory,
);

export default router;
