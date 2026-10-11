import { Router } from 'express';
import { getAcademicHistory } from '../controllers/academicRecordsController.js';
import {
  getTranscriptYears, getTranscript, downloadTranscriptPdf,} from '../controllers/transcriptController.js';
import { ROLES } from '../constants/roles.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ownRecordsOnly } from '../utils/access.js';

const router = Router();

// Reqs 54-56: Advising Students (own records only), Advisors and Coordinators.
const recordViewers = [
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR),
  ownRecordsOnly,
];

router.get('/students/:studentId/academic-history', ...recordViewers, getAcademicHistory);
router.get('/students/:studentId/transcript-years', ...recordViewers, getTranscriptYears);
router.get('/students/:studentId/transcript', ...recordViewers, getTranscript);
router.get('/students/:studentId/transcript/pdf', ...recordViewers, downloadTranscriptPdf);

export default router;
