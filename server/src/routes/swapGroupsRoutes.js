import { Router } from 'express';
import { getSwapGroups } from '../controllers/swapGroupsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';
import { errorResponse } from '../utils/apiResponse.js';

const router = Router();

const requireStudentIdentity = (req, res, next) => {
  if (!req.user?.id) {
    return errorResponse(res, 'Authentication is required.', 401);
  }

  return allowRoles(ROLES.NORMAL_STUDENT)(req, res, next);
};

router.use(requireAuth, requireStudentIdentity);
router.get('/me/swap-groups', getSwapGroups);

export default router;