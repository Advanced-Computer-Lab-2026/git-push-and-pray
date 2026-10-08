import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import authRoutes from './authRoutes.js';
import studentRoutes from './studentRoutes.js';
import userRoutes from './userRoutes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/students', studentRoutes);
router.use('/users', userRoutes);

router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);

const remainingResources = [
  'advisors',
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
