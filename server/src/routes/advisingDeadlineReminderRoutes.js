import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { summary, triggerCheck } from '../controllers/advisingDeadlineReminderController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/advising-deadline', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR), summary);
router.post('/check-advising-deadline', authenticate, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), triggerCheck);

export default router;
