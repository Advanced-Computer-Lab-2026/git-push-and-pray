import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  addAdvisor,
  lookupAdvisor,
  removeAdvisor,
  listAdvisors,
} from '../controllers/advisorController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];

// Req 11: name preview and add / Req 12: remove (email in the body)
router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.delete('/', ...coordinatorOnly, removeAdvisor);
// Advisor list feeds the Coordinator's assignment page and the directory's advisor filter (Reqs 8, 14)
router.get('/', requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), listAdvisors);

export default router;
