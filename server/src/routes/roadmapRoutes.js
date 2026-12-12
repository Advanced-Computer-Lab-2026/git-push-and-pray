import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getMyRoadmap, getStudentRoadmap } from '../controllers/roadmapController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get(
  '/me',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  getMyRoadmap,
);

router.get(
  '/:studentId',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR),
  getStudentRoadmap,
);

export default router;
