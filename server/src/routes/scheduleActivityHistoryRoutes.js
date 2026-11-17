import { Router } from 'express';
import { list } from '../controllers/scheduleActivityHistoryController.js';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/', authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), list);

export default router;
