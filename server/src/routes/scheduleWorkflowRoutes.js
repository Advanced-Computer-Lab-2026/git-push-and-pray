import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { processDraft, ready, reopen, validation } from '../controllers/scheduleWorkflowController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Reqs 79-82: Advisors and Coordinators validate a draft schedule and move it through its statuses.
router.use(requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR));

router.get('/students/:studentId/validation', validation);
router.post('/students/:studentId/ready', ready);
router.post('/students/:studentId/process', processDraft);
router.post('/students/:studentId/reopen', reopen);

export default router;
