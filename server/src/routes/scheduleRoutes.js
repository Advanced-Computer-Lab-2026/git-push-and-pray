import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';
import { getMyCourseDetails, getMySchedule } from '../controllers/scheduleController.js';

const router = Router();

router.use(requireAuth, allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT));

router.get('/me', getMySchedule);
router.get('/me/courses/:courseCode', getMyCourseDetails); // req 33

export default router;