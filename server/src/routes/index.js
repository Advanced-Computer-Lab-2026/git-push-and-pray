import { Router } from 'express';
import advisorRouter from './advisors.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import { createResourceRouter } from './createResourceRouter.js';
import offeringRoutes from './offeringRoutes.js';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';
import notificationsRouter from './notifications.routes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';

const router = Router();

// Fully implemented Curriculum Management routes (Req 16.0 - 21.0)
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/offerings', offeringRoutes);
// Mount dedicated authentication router (Requirements 1, 2, 3)
router.use('/auth', authRouter);

// Mount dedicated user profile router (Requirement 4)
router.use('/users', usersRouter);

// Mount dedicated notifications router (Requirement 5).
// It must stay ABOVE the placeholder loop below: Express uses the first matching router,
// so the real endpoints answer first and the 'notifications' placeholder is never reached.
router.use('/notifications', notificationsRouter);

// Maintain architectural skeleton placeholders for other system resources
const resources = [
  'students',
  'advisors',
  'schedule-templates',
  'schedules',
  'swaps',
  'slot-change-requests',
  'advising',
  'terms',
  'courses',
  'mandatory-course-removals',
  'extra-hours-requests',
];
resources.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

export default router;



