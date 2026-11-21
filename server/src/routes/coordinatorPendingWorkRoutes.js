import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getPendingWork } from '../controllers/coordinatorPendingWorkController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/pending-work', authenticate, allowRoles(ROLES.COORDINATOR), getPendingWork);

export default router;
