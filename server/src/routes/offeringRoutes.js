import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  createOffering,
  deleteOffering,
  deleteOfferingSlot,
  getOfferingFormOptions,
  getOfferingById,
  getOfferings,
  getPublishedOfferings,
  updateOfferingPublication,
} from '../controllers/offeringController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import {
  validateCreateOffering,
  validateOfferingPublication,
} from '../validators/offeringValidators.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.route('/form-options').get(...administratorOnly, getOfferingFormOptions);
router
  .route('/')
  .get(...administratorOnly, getOfferings)
  .post(...administratorOnly, validateCreateOffering, createOffering);
router.get('/published', requireAuth, getPublishedOfferings);
router
  .route('/:id')
  .get(...administratorOnly, getOfferingById)
  .delete(...administratorOnly, deleteOffering);
router
  .route('/:id/publication')
  .patch(...administratorOnly, validateOfferingPublication, updateOfferingPublication);
router.route('/:id/slots/:slotId').delete(...administratorOnly, deleteOfferingSlot);

export default router;
