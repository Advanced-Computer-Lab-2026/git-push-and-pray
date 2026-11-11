import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { listMyExtraHoursFinancialHistory } from '../controllers/extraHoursFinancialHistoryController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 97: Advising Student views their extra-hours payment and deferred-charge history including each record's settlement option and status.
router.get(
  '/financial-history',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  listMyExtraHoursFinancialHistory,
);

export default router;
