import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { addAdvisor, lookupAdvisor } from '../controllers/advisorController.js';
import { createPlaceholderController } from '../controllers/placeholderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const placeholder = createPlaceholderController('advisors');
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];

router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.get('/', placeholder.list);
router.get('/:id', placeholder.getById);
router.put('/:id', placeholder.update);
router.delete('/:id', placeholder.remove);

export default router;
