import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';
import notificationsRouter from './notifications.routes.js';

const router = Router();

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