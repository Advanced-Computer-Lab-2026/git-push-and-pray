import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import authRouter from './auth.routes.js';

const router = Router();

// Mount dedicated authentication router (Requirements 1, 2, 3)
router.use('/auth', authRouter);

// Maintain architectural skeleton placeholders for other system resources
const resources = [
  'users',
  'students',
  'advisors',
  'terms',
  'courses',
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

resources.forEach((resource) => router.use(`/${resource}`, createResourceRouter(resource)));

export default router;
