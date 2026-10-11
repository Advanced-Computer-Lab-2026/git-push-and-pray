import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';
import notificationsRouter from './notifications.routes.js';
import mailRoutes from './mailRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import advisorRouter from './advisors.js';
import advisorStudentRouter from './advisorRoutes.js';
import adminCourseRouter from './adminCourseRoutes.js';
import studentsRouter from './students.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import viewAdvisorScheduleRouter from './view_advisor_schedule_router.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import academicRecordsRoutes from './academicRecordsRoutes.js';
import viewAdvisorWalletBalTransRouter from './view_advisor_wallet_bal_trans.js';
import courseDetailsRoutes from './courseDetailsRoutes.js';
import swapGroupsRoutes from './swapGroupsRoutes.js';
import processedScheduleRoutes from './processedScheduleRoutes.js';
import scheduleTemplateRoutes from './scheduleTemplateRoutes.js';
import weeklyScheduleRoutes from './weeklyScheduleRoutes.js';

const router = Router();

router.use('/auth', authRouter);
router.use('/users', usersRouter);
router.use('/notifications', notificationsRouter);
router.use('/mails', mailRoutes);
router.use('/mail', mailRoutes);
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

// Requirements 33, 34, 49: schedule routes must come before the placeholder list
router.use('/schedules', courseDetailsRoutes);
router.use('/schedules', swapGroupsRoutes);
router.use('/schedules', processedScheduleRoutes);
router.use('/schedule-templates', scheduleTemplateRoutes);
router.use('/weekly-schedules', weeklyScheduleRoutes);

const placeholders = [
  'swaps',
  'slot-change-requests',
  'mandatory-course-removals',
  'extra-hours-requests',
];
placeholders.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

router.use(academicRecordsRoutes);

export default router;