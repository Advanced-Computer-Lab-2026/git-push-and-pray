import { Router } from 'express';
import {
  getAdvisorSchPref,
  listAdvisorSchPref,
  submitAdvisorSchPref,
  updateAdvisorSchPref,
} from '../controllers/submit_update_advisor_sch_prefController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();
const advisorAccess = [requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/', ...advisorAccess, listAdvisorSchPref);
router.post('/', ...advisorAccess, submitAdvisorSchPref);
router.get('/:id', ...advisorAccess, getAdvisorSchPref);
router.put('/:id', ...advisorAccess, updateAdvisorSchPref);

export default router;
