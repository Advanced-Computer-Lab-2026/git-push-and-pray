import { Router } from 'express';
import { createResourceRouter } from './createResourceRouter.js';
import scheduleTemplateRoutes from './scheduleTemplateRoutes.js';

const resources = ['auth', 'users', 'students', 'advisors', 'terms', 'courses', 'offerings', , 'schedules', 'swaps', 'slot-change-requests', 'advising', 'mandatory-course-removals', 'extra-hours-requests', 'financial-records', 'graduation-plans', 'exit-exam-requests', 'notifications', 'activity-history', 'calendar-integrations'];
const router = Router();
router.use('/schedule-templates', scheduleTemplateRoutes);
resources.forEach((resource) => router.use(`/${resource}`, createResourceRouter(resource)));
export default router;
