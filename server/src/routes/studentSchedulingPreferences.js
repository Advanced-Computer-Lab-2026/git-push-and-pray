import { Router } from 'express';
import {
  getStudentSchPref,
  listStudentSchPrefTerms,
  saveStudentSchPref,
} from '../controllers/studentSchedulingPreferenceController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();
const advisingStudentAccess = [requireAuth, allowRoles(ROLES.ADVISING_STUDENT)];

// Requirement 57 (read by Requirement 58 through /api/advising/students/:studentId/preferences)
router.get('/terms', ...advisingStudentAccess, listStudentSchPrefTerms);
router.get('/', ...advisingStudentAccess, getStudentSchPref);
router.post('/', ...advisingStudentAccess, saveStudentSchPref);
router.put('/', ...advisingStudentAccess, saveStudentSchPref);

export default router;
