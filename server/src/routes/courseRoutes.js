import { Router } from 'express';
import multer from 'multer';
import { ROLES } from '../constants/roles.js';
import {
  createCourse,
  getCourses,
  getCourseById,
  updateCourse,
  deleteCourse,
  validateCourseImport,
  importCourses,
} from '../controllers/courseController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

// Admin only routes for bulk import (Req 128)
router.post(
  '/import/validate',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  upload.single('file'),
  validateCourseImport
);

router.post(
  '/import',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  upload.single('file'),
  importCourses
);

router.route('/')
  .get(getCourses)    // Req 19.0
  .post(createCourse); // Req 18.0

router.route('/:id')
  .get(getCourseById)  // Req 19.0
  .put(updateCourse)   // Req 20.0
  .delete(deleteCourse); // Req 21.0

export default router;
