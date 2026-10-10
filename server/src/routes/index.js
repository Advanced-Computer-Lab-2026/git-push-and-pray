import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import offeringRoutes from './offeringRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import advisorRouter from './advisors.js';
import advisorStudentRouter from './advisorRoutes.js';
import adminCourseRouter from './adminCourseRoutes.js';
import studentsRouter from './students.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import viewAdvisorScheduleRouter from './view_advisor_schedule_router.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import viewAdvisorWalletBalTransRouter from './view_advisor_wallet_bal_trans.js';
import { getStudentById } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { createResourceRouter } from './createResourceRouter.js';

const router = Router();

router.use('/auth', authRouter);
router.use('/users', usersRouter);
router.use('/notifications', notificationsRouter);
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/offerings', offeringRoutes);
router.use('/students', studentsRouter);
router.use('/student-scheduling-preferences', studentSchedulingPreferencesRouter);
router.use('/advising', viewAdvisorScheduleRouter);
router.use('/advisor', advisorStudentRouter);
router.use('/admin', adminCourseRouter);
router.use('/advisors', advisorRouter);
router.use('/advisor-courses', viewAdvisorFailedUnattendedCoursesRouter);
router.use('/view_advisor_failed_unattended_courses', viewAdvisorFailedUnattendedCoursesRouter);
router.use('/advisor-wallet', viewAdvisorWalletBalTransRouter);
router.use('/view_advisor_wallet_bal_trans', viewAdvisorWalletBalTransRouter);

router.get('/users/profile', requireAuth, (req, res, next) => {
  req.params.id = 'profile';
  return getStudentById(req, res, next);
});

const placeholders = [
  'schedule-templates',
  'schedules',
  'swaps',
  'slot-change-requests',
  'mandatory-course-removals',
  'extra-hours-requests',
];
placeholders.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

router.use('/offerings', createResourceRouter('offerings'));

export default router;
