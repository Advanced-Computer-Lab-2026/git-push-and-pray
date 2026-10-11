import { Router } from 'express';
import { getMyCourseDetails, getMySchedule } from '../controllers/courseDetailsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

// Guards are attached per route: several routers share the /schedules prefix, and a
// router-level guard would also run for (and block) the other routers' paths.
const students = [requireAuth, allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT)];

router.get('/me', ...students, getMySchedule);
router.get('/me/courses/:courseCode', ...students, getMyCourseDetails);

export default router;
