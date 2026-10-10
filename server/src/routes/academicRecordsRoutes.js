import { Router } from 'express';
import { getAcademicHistory } from '../controllers/academicRecordsController.js';
import { getTranscriptYears, getTranscript } from '../controllers/transcriptController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/students/:studentId/academic-history', getAcademicHistory);
router.get('/students/:studentId/transcript-years', requireAuth, getTranscriptYears);
router.get('/students/:studentId/transcript', requireAuth, getTranscript);

export default router;