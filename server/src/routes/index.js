import { Router } from 'express';
import advisorRouter from './advisors.js';
import { createResourceRouter } from './createResourceRouter.js';
import scheduleTemplateRoutes from './scheduleTemplateRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import academicRecordsRoutes from './academicRecordsRoutes.js';

// Placeholder routes for modules that are not built yet.
// 'students', 'advisors', 'terms', 'courses' and 'advising' are removed from this list
// because they have real routers above. A placeholder for 'students' would catch
// /students/... URLs before the real routes can answer them.
const resources = [
  'auth',
  'users',
  'offerings',
  'schedules',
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

const router = Router();

// Real routes first
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/advisors', advisorRouter);
router.use('/schedule-templates', scheduleTemplateRoutes);

// Req 54, 55, 56: must come before the /students router
router.use(academicRecordsRoutes);

router.use('/students', viewAdvisorFailedUnattendedCoursesRouter);

// Placeholders last
resources.forEach((resource) => {
  router.use(`/${resource}`, createResourceRouter(resource));
});

export default router;