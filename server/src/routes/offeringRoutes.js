import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  createOffering,
  deleteOffering,
  deleteOfferingSlot,
  duplicateOfferings,
  getOfferingFormOptions,
  getOfferingById,
  getOfferings,
  getPublishedOfferings,
  updateOffering,
  updateOfferingPublication,
  updateOfferingSlot,
} from '../controllers/offeringController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import {
  validateCreateOffering,
  validateDuplicateOfferings,
  validateOfferingPublication,
  validateOfferingUpdate,
  validateSlotUpdate,
} from '../validators/offeringValidators.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/form-options').get(...administratorOnly, getOfferingFormOptions);
router.post('/duplicate', ...administratorOnly, validateDuplicateOfferings, duplicateOfferings);
router
  .route('/')
  .get(...administratorOnly, getOfferings)
  .post(...administratorOnly, validateCreateOffering, createOffering);
router.get('/published', requireAuth, getPublishedOfferings);
router
  .route('/:id')
  .get(...administratorOnly, getOfferingById)
  .put(...administratorOnly, validateOfferingUpdate, updateOffering)
  .delete(...administratorOnly, deleteOffering);
router
  .route('/:id/publication')
  .patch(...administratorOnly, validateOfferingPublication, updateOfferingPublication);
router
  .route('/:id/slots/:slotId')
  .put(...administratorOnly, validateSlotUpdate, updateOfferingSlot)
  .delete(...administratorOnly, deleteOfferingSlot);

export default router;
