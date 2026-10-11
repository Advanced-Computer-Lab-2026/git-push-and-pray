import { Router } from 'express';
import { ROLES } from '../constants/roles.js';

import {
  listStudents,
  getStudentById,
  getMyStudentProfile,
  getMyAdvisor,
  updateStudentAccountStatus,
  assignAdvisorToStudent,
} from '../controllers/studentController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const coordinatorOrAdmin = [requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];
const studentsOnly = [requireAuth, allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT)];

// Req 4 / Req 15: the logged-in student's own profile and assigned advisor
router.get('/profile', ...studentsOnly, getMyStudentProfile);

// Req 15: the logged-in advising student's own assigned advisor (name and GUC email only)
router.get('/me/advisor', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), getMyAdvisor);

// Reqs 6-9: student directory list and detail
router.get('/', ...coordinatorOrAdmin, listStudents);
router.get('/:id', ...coordinatorOrAdmin, getStudentById);

// Req 10: activate / deactivate an account
router.patch('/:id/account-status', ...administratorOnly, updateStudentAccountStatus);

// Req 14: Assign / reassign advisor to an advising student
router.put('/:id/advisor', ...coordinatorOnly, assignAdvisorToStudent);

export default router;
