import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  accept,
  reject,
  searchSubmitted,
} from '../controllers/graduationPlanCoordinatorController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(authenticate, allowRoles(ROLES.COORDINATOR));

router.get('/', searchSubmitted);
router.post('/:id/accept', accept);
router.post('/:id/reject', reject);

export default router;
