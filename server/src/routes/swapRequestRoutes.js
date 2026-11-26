import { Router } from 'express';
import {
  completeSwap,
  getMySwapRequests,
  getOpenSwapRequests,
  submitSwapRequest,
  withdrawMySwapRequest,
} from '../controllers/swapRequestController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

// Requirements 35-39: Normal Students only. The guard is per route because /schedules
// is shared by several routers (same pattern as swapGroupsRoutes).
const student = [requireAuth, allowRoles(ROLES.NORMAL_STUDENT)];

// Req 35 submit / Req 38 list my requests.
router.route('/me/swap-requests').post(...student, submitSwapRequest).get(...student, getMySwapRequests);
// Req 39 withdraw.
router.post('/me/swap-requests/:id/withdraw', ...student, withdrawMySwapRequest);
// Req 36 open eligible requests.
router.get('/swap-requests/open', ...student, getOpenSwapRequests);
// Req 37 complete one.
router.post('/swap-requests/:id/complete', ...student, completeSwap);

export default router;
