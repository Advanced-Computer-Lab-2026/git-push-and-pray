import { Router } from 'express';
import { getStudentPreferences } from '../controllers/view_advisor_schedule_controller.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

// Req 58 is read-only and is available to Advisors and Coordinators.
router.get(
  '/students/:studentId/preferences',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR),
  getStudentPreferences
);

export default router;
