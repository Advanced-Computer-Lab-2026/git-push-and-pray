import { Router } from 'express';
import advisorRouter from './advisors.js';
import { createResourceRouter } from './createResourceRouter.js';

const resources = ['auth', 'users', 'students', 'advisors', 'terms', 'courses', 'offerings', 'schedule-templates', 'schedules', 'swaps', 'slot-change-requests', 'advising', 'mandatory-course-removals', 'extra-hours-requests', 'financial-records', 'graduation-plans', 'exit-exam-requests', 'notifications', 'activity-history', 'calendar-integrations'];
const router = Router();
resources.forEach((resource) => {
  if (resource === 'advisors') {
    router.use('/advisors', advisorRouter);
    return;
  }
  router.use(`/${resource}`, createResourceRouter(resource));
});
export default router;
