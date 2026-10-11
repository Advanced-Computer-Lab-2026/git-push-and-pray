import { Router } from 'express';
import { getMyProcessedSchedule } from '../controllers/processedScheduleController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

// Req 49: Normal and Advising Students. Guard is per route because /schedules is shared by several routers.
router.get(
  '/me/processed',
  requireAuth,
  allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT),
  getMyProcessedSchedule,
);

export default router;
