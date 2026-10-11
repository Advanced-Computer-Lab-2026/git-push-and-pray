import { Router } from 'express';
import { getMyRegisteredCourses, getMyWeeklySchedule, getStudentWeeklySchedule, searchStudents } from '../controllers/weeklyScheduleController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireAuth);
router.get('/me', getMyWeeklySchedule);
router.get('/me/courses', getMyRegisteredCourses);
router.get('/students', searchStudents);
router.get('/students/:id', getStudentWeeklySchedule);
export default router;
