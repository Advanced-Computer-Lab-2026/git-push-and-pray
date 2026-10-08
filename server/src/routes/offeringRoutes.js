import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  getFormOptions,
  getOfferingById,
  getOfferings,
  updateOffering,
  updateOfferingSlot,
} from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { validateOfferingUpdate, validateSlotUpdate } from '../validators/offeringValidators.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/').get(...administratorOnly, getOfferings);

router.route('/form-options').get(...administratorOnly, getFormOptions);

router
  .route('/:id')
  .get(...administratorOnly, getOfferingById)
  .put(...administratorOnly, validateOfferingUpdate, updateOffering);

router
  .route('/:id/slots/:slotId')
  .put(...administratorOnly, validateSlotUpdate, updateOfferingSlot);

export default router;
