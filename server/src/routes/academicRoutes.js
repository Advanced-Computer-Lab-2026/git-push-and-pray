import { Router } from 'express';
import { authorize, protect } from '../middleware/authMiddleware.js'; // req 1 (teammate)
import {
  downloadTranscriptPdf,
  getAcademicHistory,
  getTranscript,
  getTranscriptYears,
} from '../controllers/academicController.js';

const router = Router();

router.use(protect, authorize('Advising Student', 'Advisor', 'Coordinator'));

// :studentId is the student ID (e.g. 64-12345), or 'me' for an Advising Student
router.get('/students/:studentId/history', getAcademicHistory); // req 54
router.get('/students/:studentId/transcript/years', getTranscriptYears); // req 55
router.get('/students/:studentId/transcript/pdf', downloadTranscriptPdf); // req 56
router.get('/students/:studentId/transcript', getTranscript); // req 55

export default router;
