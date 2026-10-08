import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import submitUpdateAdvisorScheduleRouter from './submitUpdateadvisorschRouter.js';

const resources = ['auth', 'users', 'students', 'advisors', 'terms', 'courses', 'offerings', 'schedule-templates', 'schedules', 'swaps', 'slot-change-requests', 'advising', 'mandatory-course-removals', 'extra-hours-requests', 'financial-records', 'graduation-plans', 'exit-exam-requests', 'notifications', 'activity-history', 'calendar-integrations'];
const router = Router();
router.use('/advising/preferences', submitUpdateAdvisorScheduleRouter);
resources.forEach((resource) => router.use(`/${resource}`, createResourceRouter(resource)));
export default router;
