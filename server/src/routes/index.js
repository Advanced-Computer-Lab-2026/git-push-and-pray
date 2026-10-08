import { Router } from 'express';
import authRoutes from './authRoutes.js';
import advisorRoutes from './advisorRoutes.js';
import adminCourseRoutes from './adminCourseRoutes.js';
import { createResourceRouter } from './createResourceRouter.js';

const resources = ['users', 'students', 'advisors', 'terms', 'courses', 'offerings', 'schedule-templates', 'schedules', 'swaps', 'slot-change-requests', 'advising', 'mandatory-course-removals', 'extra-hours-requests', 'financial-records', 'graduation-plans', 'exit-exam-requests', 'notifications', 'activity-history', 'calendar-integrations'];
const router = Router();

router.use('/auth', authRoutes);
router.use('/advisor', advisorRoutes);
router.use('/admin', adminCourseRoutes);

resources.forEach((resource) => router.use(`/${resource}`, createResourceRouter(resource)));

export default router;
