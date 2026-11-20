import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getMyAccepted } from '../controllers/graduationPlanStudentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/accepted', authenticate, allowRoles(ROLES.ADVISING_STUDENT), getMyAccepted);

export default router;
