import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import offeringRoutes from './offeringRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import advisorRouter from './advisors.js';
import studentsRouter from './students.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import viewAdvisorScheduleRouter from './view_advisor_schedule_router.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import viewAdvisorWalletBalTransRouter from './view_advisor_wallet_bal_trans.js';
import { getStudentById } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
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

// Skeleton placeholder routes for other modules
const remainingResources = [
  'auth',
  'users',
  'students',
  'advisors',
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
