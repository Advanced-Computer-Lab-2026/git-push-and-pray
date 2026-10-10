import { Router } from 'express';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';
import notificationsRouter from './notifications.routes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import advisorRouter from './advisors.js';
import studentsRouter from './students.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import viewAdvisorWalletBalTransRouter from './view_advisor_wallet_bal_trans.js';
import { createResourceRouter } from './createResourceRouter.js';

const router = Router();

// Auth (Req 1, 2, 3)
router.use('/auth', authRouter);

// User profiles (Req 4)
router.use('/users', usersRouter);

// Notifications (Req 5) — must stay above the placeholder loop
router.use('/notifications', notificationsRouter);

// Curriculum Management (Req 16–21)
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/offerings', offeringRoutes);

// Student directory & scheduling preferences
router.use('/students', studentsRouter);
router.use('/student-scheduling-preferences', studentSchedulingPreferencesRouter);

// Advisor management
router.use('/advisors', advisorRouter);
router.use('/advisor-courses', viewAdvisorFailedUnattendedCoursesRouter);
router.use('/advisor-wallet', viewAdvisorWalletBalTransRouter);

// Skeleton placeholders for sections not yet implemented
const placeholders = [
  'schedule-templates',
  'schedules',
  'swaps',
  'slot-change-requests',
  'advising',
  'mandatory-course-removals',
  'extra-hours-requests',
];
placeholders.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

export default router;
