import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { deleteOffering, deleteOfferingSlot } from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/:id').delete(...administratorOnly, deleteOffering);
router.route('/:id/slots/:slotId').delete(...administratorOnly, deleteOfferingSlot);

export default router;
