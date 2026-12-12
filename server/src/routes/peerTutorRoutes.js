import { Router } from 'express';
import multer from 'multer';
import { ROLES } from '../constants/roles.js';
import * as peerTutor from '../controllers/peerTutorController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { AppError } from '../utils/AppError.js';

// Peer Tutor Program. Every student can take part: advising and normal students both have
// transcripts (eligibility) and wallets (rewards). Pairings without an advisor go to any advisor.
const router = Router();
const STUDENTS = [ROLES.ADVISING_STUDENT, ROLES.NORMAL_STUDENT];
const ADVISOR = ROLES.ADVISOR;
const ADMIN = ROLES.ADMINISTRATOR;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (String(file.originalname || '').toLowerCase().endsWith('.pdf')
    ? cb(null, true)
    : cb(new AppError('Only .pdf files are accepted.', 400))),
});

function handlePdfUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new AppError('File exceeds the 5 MB limit.', 400));
    return next(err instanceof AppError ? err : new AppError(err.message, 400));
  });
}

router.use(requireAuth);

// Admin policy and results
router.get('/policy', allowRoles(ADMIN, ADVISOR), peerTutor.readPolicy);
router.put('/policy', allowRoles(ADMIN), peerTutor.savePolicy);
router.get('/results', allowRoles(ADMIN, ADVISOR), peerTutor.readResults);

// Tutor applications
router.get('/eligibility', allowRoles(...STUDENTS), peerTutor.readEligibility);
router.post('/tutor-profiles', allowRoles(...STUDENTS), peerTutor.applyTutor);
router.get('/tutor-profiles/me', allowRoles(...STUDENTS), peerTutor.readMyTutorProfiles);
router.get('/tutor-profiles', allowRoles(ADVISOR), peerTutor.readTutorProfiles);
router.post('/tutor-profiles/decision', allowRoles(ADVISOR), peerTutor.decideTutors);

// Find a tutor and pairings
// Advisors search every course (all=1) when uploading material.
router.get('/courses', allowRoles(...STUDENTS, ADVISOR), peerTutor.readTutorCourses);
router.get('/courses/:courseId/tutors', allowRoles(...STUDENTS), peerTutor.readCourseTutors);
router.post('/pairings', allowRoles(...STUDENTS), peerTutor.createPairing);
router.get('/pairings', allowRoles(...STUDENTS, ADVISOR, ADMIN), peerTutor.readPairings);
router.post('/pairings/decision', allowRoles(ADVISOR), peerTutor.decidePairing);
router.get('/pairings/:id', allowRoles(...STUDENTS, ADVISOR), peerTutor.readPairing);
router.patch('/pairings/:id/reward-type', allowRoles(ADVISOR), peerTutor.updateRewardType);
router.get('/pairings/:id/suggested-times', allowRoles(...STUDENTS), peerTutor.readSuggestedTimes);

// Sessions and messaging
router.get('/pairings/:id/sessions', allowRoles(...STUDENTS, ADVISOR), peerTutor.readSessions);
router.post('/pairings/:id/sessions', allowRoles(...STUDENTS), peerTutor.createSession);
router.post('/sessions/:sessionId/confirm', allowRoles(...STUDENTS), peerTutor.confirmTutorSession);
router.get('/pairings/:id/messages', allowRoles(...STUDENTS, ADVISOR), peerTutor.readMessages);
router.post('/pairings/:id/messages', allowRoles(...STUDENTS), peerTutor.postMessage);

// Material and AI practice tests (students never see drafts or answers)
router.post('/materials', allowRoles(ADVISOR), peerTutor.uploadMaterial);
router.post('/materials/pdf', allowRoles(ADVISOR), handlePdfUpload, peerTutor.uploadMaterialPdf);
router.get('/materials', allowRoles(ADVISOR), peerTutor.readMaterials);
router.post('/materials/:id/generate', allowRoles(ADVISOR), peerTutor.generateTest);
router.get('/tests', allowRoles(...STUDENTS, ADVISOR), peerTutor.readTests);
router.get('/tests/:id', allowRoles(...STUDENTS, ADVISOR), peerTutor.readTest);
router.put('/tests/:id', allowRoles(ADVISOR), peerTutor.editTest);
router.post('/tests/:id/approve', allowRoles(ADVISOR), peerTutor.approveDraftTest);
router.post('/tests/:id/attempts', allowRoles(...STUDENTS), peerTutor.createAttempt);
router.get('/attempts/me', allowRoles(...STUDENTS), peerTutor.readMyAttempts);
router.get('/attempts/:id/report', allowRoles(...STUDENTS, ADVISOR), peerTutor.readReport);

export default router;
