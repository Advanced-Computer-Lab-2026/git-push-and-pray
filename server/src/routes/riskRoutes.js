import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  getRiskByStudent,
  getRiskList,
  getRiskOverviewSummary,
  postRiskReview,
} from '../controllers/riskController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  getRiskList,
);

router.get(
  '/summary',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  getRiskOverviewSummary,
);

router.get(
  '/:studentId',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  getRiskByStudent,
);

router.post(
  '/:studentId/review',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR),
  postRiskReview,
);

export default router;
