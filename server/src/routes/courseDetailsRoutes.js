import { Router } from 'express';
import { getMyCourseDetails, getMySchedule } from '../controllers/courseDetailsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';
import { errorResponse } from '../utils/apiResponse.js';

const router = Router();

const requireStudentIdentity = (req, res, next) => {
  if (!req.user?.id) {
    return errorResponse(res, 'Authentication is required.', 401);
  }

  return allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT)(req, res, next);
};

router.use(requireAuth, requireStudentIdentity);
router.get('/me', getMySchedule);
router.get('/me/courses/:courseCode', getMyCourseDetails);

export default router;