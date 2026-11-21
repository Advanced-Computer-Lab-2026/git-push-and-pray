import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  getGlobalHistory,
  getStudentHistory,
} from '../controllers/scheduleActivityHistoryController.js';
import { exportCsv, list } from '../controllers/scheduleActivityHistoryController.js';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const staff = [authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/student/:studentId', ...staff, getStudentHistory);
router.get('/', ...staff, getGlobalHistory);

const coordinatorOrAdministrator = [authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/export', ...coordinatorOrAdministrator, exportCsv);
router.get('/', ...coordinatorOrAdministrator, list);

export default router;
