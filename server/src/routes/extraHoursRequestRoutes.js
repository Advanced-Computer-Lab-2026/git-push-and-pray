import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getMyApproved, listMyApproved } from '../controllers/extraHoursRequestController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 88: the Advising Student views their own Coordinator-approved extra-hours requests.
router.get('/approved', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), listMyApproved);
router.get('/approved/:id', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), getMyApproved);

export default router;
