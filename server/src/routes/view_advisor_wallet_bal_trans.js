import { Router } from 'express';
import { viewAdvisorWalletBalanceAndTransactions } from '../controllers/view_advisor_wallet_bal_trans.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  viewAdvisorWalletBalanceAndTransactions,
);

export default router;
