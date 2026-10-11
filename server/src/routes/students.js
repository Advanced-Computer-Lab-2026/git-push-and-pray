import { Router } from 'express';
import { ROLES } from '../constants/roles.js';

import {
  listStudents,
  getStudentById,
  updateStudentAccountStatus,
  assignAdvisorToStudent,
} from '../controllers/studentController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const coordinatorOrAdmin = [requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

// Requirement 15 / Profile lookup
router.get('/profile', requireAuth, getStudentById);

// Student directory list and detail
router.get('/', ...coordinatorOrAdmin, listStudents);
router.get('/:id', requireAuth, getStudentById);

// Update account status
router.patch(
  '/:id/account-status',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  updateStudentAccountStatus,
);

// Requirement 14: Assign / reassign advisor to student
router.put('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);
router.patch('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);
router.post('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);

export default router;
