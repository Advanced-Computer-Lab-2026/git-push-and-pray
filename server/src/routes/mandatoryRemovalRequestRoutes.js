import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { create, list } from '../controllers/mandatoryRemovalRequestController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 64: Advisors request the removal of a mandatory course (approval is a later requirement).
router.post('/:id/removal-requests', requireAuth, allowRoles(ROLES.ADVISOR), create);
router.get('/:id/removal-requests', requireAuth, allowRoles(ROLES.ADVISOR), list);

export default router;
