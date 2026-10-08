import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import offeringRoutes from './offeringRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';

const router = Router();

// Fully implemented Curriculum Management routes (Req 16.0 - 21.0)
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

router.use('/offerings', createResourceRouter('offerings'));

export default router;
