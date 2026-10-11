import { Router } from 'express';
import { getMyProcessedSchedule } from '../controllers/processedScheduleController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { errorResponse } from '../utils/apiResponse.js';

const router = Router();

const requireUserId = (req, res, next) => {
  if (!req.user?.id) {
    return errorResponse(res, 'Authentication is required.', 401);
  }
  return next();
};

router.use(requireAuth, requireUserId);
router.get('/me/processed', getMyProcessedSchedule);

export default router;