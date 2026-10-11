import { Router } from 'express';
import advisorRouter from './advisors.js';
import { createResourceRouter } from './createResourceRouter.js';
import scheduleTemplateRoutes from './scheduleTemplateRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import academicRecordsRoutes from './academicRecordsRoutes.js';
import courseDetailsRoutes from './courseDetailsRoutes.js';
import swapGroupsRoutes from './swapGroupsRoutes.js';
import processedScheduleRoutes from './processedScheduleRoutes.js';

const router = Router();

// Real routes first
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/advisors', advisorRouter);
router.use('/schedule-templates', scheduleTemplateRoutes);

// Req 54, 55, 56. Must come before /students, so the /students router
// doesn't handle these URLs first.
router.use(academicRecordsRoutes);

router.use('/students', viewAdvisorFailedUnattendedCoursesRouter);
router.use('/schedules', courseDetailsRoutes);
router.use('/schedules', swapGroupsRoutes);
router.use('/schedules', processedScheduleRoutes);

// Placeholder routes for modules not built yet.
// 'students', 'advisors', 'terms', 'courses' and 'advising' are not listed here
// because they have real routers above.
const placeholderResources = [
  'auth',
  'users',
  'offerings',
  'swaps',
  'slot-change-requests',
  'mandatory-course-removals',
  'extra-hours-requests',
  'financial-records',
  'graduation-plans',
  'exit-exam-requests',
  'notifications',
  'activity-history',
  'calendar-integrations',
];

placeholderResources.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

export default router;