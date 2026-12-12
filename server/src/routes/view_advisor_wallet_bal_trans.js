import { Router } from 'express';
import { viewAdvisorWalletBalanceAndTransactions } from '../controllers/view_advisor_wallet_bal_trans.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  // Normal students can earn peer-tutor rewards too, so they can see their own wallet.
  allowRoles(ROLES.ADVISING_STUDENT, ROLES.NORMAL_STUDENT),
  viewAdvisorWalletBalanceAndTransactions,
);

export default router;
