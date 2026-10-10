import { Router } from 'express';
import { getRegisteredCourseSchedule } from '../controllers/scheduleController.js';
import { getStudentRegistrations } from '../controllers/registrationController.js';


const router = Router();

router.get('/students/:studentId/enrollments', getStudentRegistrations);         
router.get('/enrollments/:enrollmentId/schedule', getRegisteredCourseSchedule); 

export default router;