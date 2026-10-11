import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  addAdvisor,
  lookupAdvisor,
  removeAdvisor,
  listAdvisors,
} from '../controllers/advisorController.js';
import { createPlaceholderController } from '../controllers/placeholderController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const placeholder = createPlaceholderController('advisors');
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];

router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.delete('/', ...coordinatorOnly, removeAdvisor);
router.delete('/:id', ...coordinatorOnly, removeAdvisor);
router.post('/remove', ...coordinatorOnly, removeAdvisor);
router.get('/', listAdvisors);
router.get('/:id', placeholder.getById);
router.put('/:id', placeholder.update);

export default router;
