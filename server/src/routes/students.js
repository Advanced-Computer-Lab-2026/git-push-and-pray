import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { listStudents, updateStudentAccountStatus, getStudentById } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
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

router.get('/profile', requireAuth, getStudentById);
router.get(
  '/',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  listStudents,
);
router.get('/:id', requireAuth, getStudentById);
router.patch(
  '/:id/account-status',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  updateStudentAccountStatus,
);
// Requirement 14: Assign / reassign advisor to student
router.put('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);
router.patch('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);
router.post('/:id/advisor', ...coordinatorOrAdmin, assignAdvisorToStudent);

// Student directory list and detail
router.get('/', ...coordinatorOrAdmin, listStudents);
router.get('/:id', requireAuth, getStudentById);

// Update account status
router.patch('/:id/account-status', ...coordinatorOrAdmin, updateStudentAccountStatus);

export default router;
