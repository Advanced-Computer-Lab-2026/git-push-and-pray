import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  addAdvisor,
  lookupAdvisor,
  removeAdvisor,
  listAdvisors,
} from '../controllers/advisorController.js';
import {
  getAdvisorSchPref,
  listAdvisorSchPref,
  submitAdvisorSchPref,
  updateAdvisorSchPref,
} from '../controllers/submit_update_advisor_sch_prefController.js';
import { createPlaceholderController } from '../controllers/placeholderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const placeholder = createPlaceholderController('advisors');
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];
const advisorAccess = [requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/lookup', ...coordinatorOnly, lookupAdvisor);
router.post('/', ...coordinatorOnly, addAdvisor);
router.delete('/', ...coordinatorOnly, removeAdvisor);
router.delete('/:id', ...coordinatorOnly, removeAdvisor);
router.post('/remove', ...coordinatorOnly, removeAdvisor);
router.get('/scheduling-preferences', ...advisorAccess, listAdvisorSchPref);
router.post('/scheduling-preferences', ...advisorAccess, submitAdvisorSchPref);
router.get('/:id/scheduling-preferences', ...advisorAccess, getAdvisorSchPref);
router.put('/:id/scheduling-preferences', ...advisorAccess, updateAdvisorSchPref);
router.get('/', listAdvisors);
router.get('/:id', placeholder.getById);
router.put('/:id', placeholder.update);

export default router;
