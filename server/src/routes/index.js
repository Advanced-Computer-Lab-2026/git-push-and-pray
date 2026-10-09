import { Router } from 'express';
import advisorRouter from './advisors.js';
import { createResourceRouter } from './createResourceRouter.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import studentRoutes from './students.js';
import { getStudentById } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

// Fully implemented Curriculum Management routes (Req 16.0 - 21.0)
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/advisors', advisorRouter);
router.use('/students', studentRoutes);

// User profile endpoints (Req 15 & profile lookup)
router.get('/users/profile', requireAuth, (req, res, next) => {
  req.params.id = 'profile';
  return getStudentById(req, res, next);
});
router.get('/users/profile/me', requireAuth, (req, res, next) => {
  req.params.id = 'profile';
  return getStudentById(req, res, next);
});

// Skeleton placeholder routes for other modules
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
