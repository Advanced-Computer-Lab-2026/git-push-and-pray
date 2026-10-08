import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { validateCourseImport, importCourses } from '../controllers/courseImportController.js';

/** Legacy path kept unused; admin import is mounted at /api/admin/courses/*. */
const router = Router();
router.post('/import/validate', requireAuth, allowRoles(ROLES.ADMINISTRATOR), validateCourseImport);
router.post('/import', requireAuth, allowRoles(ROLES.ADMINISTRATOR), importCourses);
export default router;
