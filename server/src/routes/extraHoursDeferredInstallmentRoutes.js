import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { confirmNextInstallment } from '../controllers/extraHoursDeferredInstallmentController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 92: Advising Student confirms that the approved extra-hours amount will be added to their next university installment.
router.post(
  '/approved/:id/confirm-installment',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  confirmNextInstallment,
);

export default router;
