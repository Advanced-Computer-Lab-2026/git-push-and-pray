import { Router } from 'express';
import { exportCsv, list } from '../controllers/scheduleActivityHistoryController.js';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

// Requirements 124-126: mounted at /api/schedule-activity-history.
const router = Router();

const coordinatorOrAdministrator = [authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/export', ...coordinatorOrAdministrator, exportCsv);
router.get('/', ...coordinatorOrAdministrator, list);

export default router;
