import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { payExtraHoursNow } from '../controllers/extraHoursPaymentNowController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 91: Advising Student pays an approved extra-hours request now via wallet or sandbox gateway.
router.post(
  '/approved/:id/pay-now',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  payExtraHoursNow,
);

export default router;
