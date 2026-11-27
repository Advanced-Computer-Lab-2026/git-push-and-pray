import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  cancelDeferredCharge,
  getReversibleFinancialRecords,
  refundPaidCharge,
  seedSampleReversibleCharges,
  submitReversalRequest,
} from '../controllers/extraHoursReversalController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const staffOnly = [requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
// an unpaid deferred charge for an eligible cancelled request.
router.get('/reversals', ...staffOnly, getReversibleFinancialRecords);
router.post('/reversals/requests/:id', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), submitReversalRequest);
router.post('/reversals/sample', ...staffOnly, seedSampleReversibleCharges);
router.post('/reversals/payments/:id/refund', ...staffOnly, refundPaidCharge);
router.post('/reversals/deferred/:id/cancel', ...staffOnly, cancelDeferredCharge);

export default router;
