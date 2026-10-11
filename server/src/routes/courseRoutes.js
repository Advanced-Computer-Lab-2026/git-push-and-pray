import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import {
  createCourse,
  deleteCourse,
  getCourseById,
  getCourses,
  updateCourse,
} from '../controllers/courseController.js';

const router = Router();
// Reqs 18, 20, 21: only Administrators change the catalogue; every signed-in role may read it.
// CSV import (Req 128) lives under /api/admin/courses/import.
const catalogueManagers = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

router.get('/', requireAuth, getCourses);
router.post('/', ...catalogueManagers, createCourse);
router.get('/:id', requireAuth, getCourseById);
router.put('/:id', ...catalogueManagers, updateCourse);
router.delete('/:id', ...catalogueManagers, deleteCourse);

export default router;
