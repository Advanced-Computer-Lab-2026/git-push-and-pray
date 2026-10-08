import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import offeringRoutes from './offeringRoutes.js';

const placeholderResources = [
  'auth',
  'users',
  'students',
  'advisors',
  'terms',
  'courses',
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

const router = Router();

router.use('/offerings', offeringRoutes);

placeholderResources.forEach((resource) =>
  router.use(`/${resource}`, createResourceRouter(resource)),
);

export default router;
