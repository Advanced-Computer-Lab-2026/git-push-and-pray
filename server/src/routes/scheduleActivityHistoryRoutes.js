import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  getGlobalHistory,
  getStudentHistory,
} from '../controllers/scheduleActivityHistoryController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const staff = [authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/student/:studentId', ...staff, getStudentHistory);
router.get('/', ...staff, getGlobalHistory);

export default router;
