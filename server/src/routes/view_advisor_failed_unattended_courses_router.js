import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  getCandidates,
  putCourseAttendance,
  putCourseRecord,
} from '../controllers/view_advisor_failed_unattended_courses_controller.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get(
  '/:id/mandatory-course-candidates',
  requireAuth,
  allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR),
  getCandidates,
);
router.put(
  '/:id/course-records/:courseId',
  requireAuth,
  allowRoles(ROLES.COORDINATOR),
  putCourseRecord,
);
router.put(
  '/:id/course-records/:courseId/attendance/:sessionKey',
  requireAuth,
  allowRoles(ROLES.COORDINATOR),
  putCourseAttendance,
);

export default router;
