import { Router } from 'express';
import {
  completeCalendarConnection,
  listCalendarConnections,
  startCalendarConnection,
  studentOnly,
  syncCalendar,
} from '../controllers/calendarIntegrationController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/providers/:provider/callback', completeCalendarConnection);
router.use(requireAuth, studentOnly);
router.get('/providers/:provider/connect', startCalendarConnection);
router.get('/me', listCalendarConnections);
router.post('/providers/:provider/sync', syncCalendar);

export default router;
