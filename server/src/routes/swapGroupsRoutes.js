import { Router } from 'express';
import { getSwapGroups } from '../controllers/swapGroupsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

// Req 34: Normal Students only. Guard is per route because /schedules is shared by several routers.
router.get('/me/swap-groups', requireAuth, allowRoles(ROLES.NORMAL_STUDENT), getSwapGroups);

export default router;
