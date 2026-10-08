import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { updateOffering, updateOfferingSlot } from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { validateOfferingUpdate, validateSlotUpdate } from '../validators/offeringValidators.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/:id').put(...administratorOnly, validateOfferingUpdate, updateOffering);

router
  .route('/:id/slots/:slotId')
  .put(...administratorOnly, validateSlotUpdate, updateOfferingSlot);

export default router;
