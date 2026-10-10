import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import {
  createCourse,
  deleteCourse,
  getCourseById,
  getCourses,
  importCourses,
  updateCourse,
  validateCourseImport,
} from '../controllers/courseController.js';

const router = Router();
const catalogueManagers = [requireAuth, allowRoles(ROLES.ADMINISTRATOR, ROLES.COORDINATOR)];

router.get('/', requireAuth, getCourses);
router.post('/', ...catalogueManagers, createCourse);
router.get('/:id', requireAuth, getCourseById);
router.put('/:id', ...catalogueManagers, updateCourse);
router.delete('/:id', ...catalogueManagers, deleteCourse);

router.post(
  '/import/validate',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  validateCourseImport,
);
router.post('/import', requireAuth, allowRoles(ROLES.ADMINISTRATOR), importCourses);

export default router;
