import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  createOffering,
  getFormOptions,
  getOfferingById,
  getOfferings,
} from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { validateCreateOffering } from '../validators/offeringValidators.js';

const router = Router();

router
  .route('/')
  .get(getOfferings)
  .post(requireAuth, allowRoles(ROLES.ADMINISTRATOR), validateCreateOffering, createOffering);

router.route('/form-options').get(getFormOptions);

router.route('/:id').get(getOfferingById);

export default router;
