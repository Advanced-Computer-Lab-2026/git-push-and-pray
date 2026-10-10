import { Router } from 'express';
import {
  getStudentSchPref,
  listStudentSchPref,
  submitStudentSchPref,
  updateStudentSchPref,
} from '../controllers/studentSchedulingPreferenceController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();
const advisingStudentAccess = [requireAuth, allowRoles(ROLES.ADVISING_STUDENT)];

router.get('/', ...advisingStudentAccess, listStudentSchPref);
router.post('/', ...advisingStudentAccess, submitStudentSchPref);
router.get('/:id', ...advisingStudentAccess, getStudentSchPref);
router.put('/:id', ...advisingStudentAccess, updateStudentSchPref);

export default router;
