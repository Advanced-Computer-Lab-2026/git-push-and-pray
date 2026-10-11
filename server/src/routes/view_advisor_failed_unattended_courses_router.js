import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getCandidates } from '../controllers/view_advisor_failed_unattended_courses_controller.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 61: failed and unattended courses as mandatory-course candidates
router.get(
  '/:id/mandatory-course-candidates',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR),
  getCandidates,
);

export default router;
