import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  assignAdvisorToStudent,
  listStudents,
  getStudentById,
} from '../controllers/studentController.js';
import { createPlaceholderController } from '../controllers/placeholderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const placeholder = createPlaceholderController('students');
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];

// Requirement 14: Assign / reassign advisor to student
router.put('/:id/advisor', ...coordinatorOnly, assignAdvisorToStudent);
router.patch('/:id/advisor', ...coordinatorOnly, assignAdvisorToStudent);
router.post('/:id/advisor', ...coordinatorOnly, assignAdvisorToStudent);

// Student directory list and detail
router.get('/', listStudents);
router.get('/:id', getStudentById);

// Placeholders for other student endpoints
router.post('/', placeholder.create);
router.put('/:id', placeholder.update);
router.delete('/:id', placeholder.remove);

export default router;
