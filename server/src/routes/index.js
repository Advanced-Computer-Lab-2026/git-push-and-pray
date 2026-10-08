import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';

const router = Router();

// Mount dedicated authentication router (Requirements 1, 2, 3)
router.use('/auth', authRouter);

// Mount dedicated user profile router (Requirement 4)
router.use('/users', usersRouter);

// Maintain architectural skeleton placeholders for other system resources
const resources = [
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
