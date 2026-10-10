import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  createOffering,
  deleteOffering,
  deleteOfferingSlot,
  getOfferingFormOptions,
  getOfferingById,
  getOfferings,
} from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { validateCreateOffering } from '../validators/offeringValidators.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/form-options').get(...administratorOnly, getOfferingFormOptions);
router
  .route('/')
  .get(...administratorOnly, getOfferings)
  .post(...administratorOnly, validateCreateOffering, createOffering);
router.route('/:id').get(...administratorOnly, getOfferingById).delete(...administratorOnly, deleteOffering);
router.route('/:id/slots/:slotId').delete(...administratorOnly, deleteOfferingSlot);

export default router;
