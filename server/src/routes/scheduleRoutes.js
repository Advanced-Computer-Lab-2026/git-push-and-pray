import { Router } from 'express';
import { authorize, protect } from '../middleware/authMiddleware.js'; // req 1 (teammate)
import {
  downloadMySchedule,
  getMyCourseDetails,
  getMySchedule,
} from '../controllers/scheduleController.js';

const router = Router();

router.use(protect, authorize('Normal Student', 'Advising Student'));

router.get('/me', getMySchedule);
router.get('/me/download', downloadMySchedule); // req 49
router.get('/me/courses/:courseCode', getMyCourseDetails); // req 33

export default router;
