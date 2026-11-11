import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { selectPaymentChoice } from '../controllers/extraHoursPaymentChoiceController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 90: Advising Student chooses to pay an approved extra-hours request now or add its amount to the next installment.
router.patch(
  '/approved/:id/payment-choice',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  selectPaymentChoice,
);

export default router;
