import { Router } from 'express';
import { getRegisteredCourseSchedule } from '../controllers/scheduleController.js';
import { getStudentRegistrations } from '../controllers/registrationController.js';
//import { getSwapEligibleGroups } from '../controllers/swapController.js';
import { getAcademicHistory } from '../controllers/academicRecordsController.js';
import { getTranscriptYears, getTranscript, downloadTranscriptPdf } from '../controllers/transcriptController.js';

const router = Router();

router.get('/students/:studentId/enrollments', getStudentRegistrations);          // lists registrations
router.get('/enrollments/:enrollmentId/schedule', getRegisteredCourseSchedule);   // Req 33
router.get('/students/:studentId/terms/:termId/swap-groups', getSwapEligibleGroups); // Req 34
router.get('/students/:studentId/academic-history', getAcademicHistory);          // Req 54
router.get('/students/:studentId/transcript-years', getTranscriptYears);          // Req 55
router.get('/students/:studentId/transcript', getTranscript);                     // Req 55
router.get('/students/:studentId/transcript/pdf', downloadTranscriptPdf);         // Req 56

export default router;