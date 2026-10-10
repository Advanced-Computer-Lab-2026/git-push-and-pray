import { Router } from 'express';
import advisorRouter from './advisors.js';
import { createResourceRouter } from './createResourceRouter.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import registrationRoutes from './registrationRoutes.js';

const router = Router();

// Fully implemented Curriculum Management routes (Req 16.0 - 21.0)
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/advisors', advisorRouter);

// Requirement 33: registered courses and their schedules
router.use(registrationRoutes);

// Skeleton placeholder routes for other modules.
// 'students' is removed from this list because it has real routes above.
const remainingResources = [
  'auth',
  'users',
  'offerings',
  'schedule-templates',
  'schedules',
  'swaps',
  'slot-change-requests',
  'advising',
  'mandatory-course-removals',
  'extra-hours-requests',
  'financial-records',
  'graduation-plans',
  'exit-exam-requests',
  'notifications',
  'activity-history',
  'calendar-integrations',
];

remainingResources.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

export default router;