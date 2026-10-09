import { Router } from 'express';
import advisorRouter from './advisors.js';
import submitUpdateAdvisorSchPrefRouter from './submit_update_advisor_sch_pref.js';
import { createResourceRouter } from './createResourceRouter.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import studentRoutes from './students.js';

const router = Router();

// Fully implemented Curriculum Management routes (Req 16.0 - 21.0)
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/advisors', advisorRouter);
router.use('/students', studentRoutes);
router.use('/submit_update_advisor_sch_pref', submitUpdateAdvisorSchPrefRouter);
router.use('/advisor-scheduling-preferences', submitUpdateAdvisorSchPrefRouter);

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
