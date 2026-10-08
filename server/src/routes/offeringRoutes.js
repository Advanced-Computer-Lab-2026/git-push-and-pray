import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { getOfferingById, getOfferings } from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/').get(...administratorOnly, getOfferings);
router.route('/:id').get(...administratorOnly, getOfferingById);

export default router;
