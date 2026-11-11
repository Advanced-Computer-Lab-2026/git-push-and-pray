import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  listGatewayPayments,
  recordGatewayAttempt,
  retryGatewayPaymentAttempt,
} from '../controllers/extraHoursGatewayRetryController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 93: Advising Student views and retries a failed or cancelled third-party gateway payment.
router.get(
  '/approved/:id/gateway-payments',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  listGatewayPayments,
);
router.post(
  '/approved/:id/gateway-payments/attempt',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  recordGatewayAttempt,
);
router.post(
  '/approved/:id/gateway-payments/retry',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  retryGatewayPaymentAttempt,
);

export default router;
