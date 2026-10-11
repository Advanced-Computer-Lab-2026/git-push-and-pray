import { Router } from 'express';
import { getMyWeeklySchedule, getStudentWeeklySchedule, searchStudents } from '../controllers/weeklyScheduleController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireAuth);
router.get('/me', getMyWeeklySchedule);
router.get('/students', searchStudents);
router.get('/students/:id', getStudentWeeklySchedule);
export default router;
