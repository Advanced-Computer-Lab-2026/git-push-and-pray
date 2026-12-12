import { Router } from 'express';
import multer from 'multer';
import { ROLES } from '../constants/roles.js';
import * as peerTutor from '../controllers/peerTutorController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { AppError } from '../utils/AppError.js';

// Peer Tutor Program. Students are advising students (they have transcripts and wallets).
const router = Router();
const STUDENT = ROLES.ADVISING_STUDENT;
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
router.get('/eligibility', allowRoles(STUDENT), peerTutor.readEligibility);
router.post('/tutor-profiles', allowRoles(STUDENT), peerTutor.applyTutor);
router.get('/tutor-profiles/me', allowRoles(STUDENT), peerTutor.readMyTutorProfiles);
router.get('/tutor-profiles', allowRoles(ADVISOR), peerTutor.readTutorProfiles);
router.post('/tutor-profiles/decision', allowRoles(ADVISOR), peerTutor.decideTutors);

// Find a tutor and pairings
// Advisors search every course (all=1) when uploading material.
router.get('/courses', allowRoles(STUDENT, ADVISOR), peerTutor.readTutorCourses);
router.get('/courses/:courseId/tutors', allowRoles(STUDENT), peerTutor.readCourseTutors);
router.post('/pairings', allowRoles(STUDENT), peerTutor.createPairing);
router.get('/pairings', allowRoles(STUDENT, ADVISOR, ADMIN), peerTutor.readPairings);
router.post('/pairings/decision', allowRoles(ADVISOR), peerTutor.decidePairing);
router.get('/pairings/:id', allowRoles(STUDENT, ADVISOR), peerTutor.readPairing);
router.patch('/pairings/:id/reward-type', allowRoles(ADVISOR), peerTutor.updateRewardType);
router.get('/pairings/:id/suggested-times', allowRoles(STUDENT), peerTutor.readSuggestedTimes);

// Sessions and messaging
router.get('/pairings/:id/sessions', allowRoles(STUDENT, ADVISOR), peerTutor.readSessions);
router.post('/pairings/:id/sessions', allowRoles(STUDENT), peerTutor.createSession);
router.post('/sessions/:sessionId/confirm', allowRoles(STUDENT), peerTutor.confirmTutorSession);
router.get('/pairings/:id/messages', allowRoles(STUDENT, ADVISOR), peerTutor.readMessages);
router.post('/pairings/:id/messages', allowRoles(STUDENT), peerTutor.postMessage);

// Material and AI practice tests (students never see drafts or answers)
router.post('/materials', allowRoles(ADVISOR), peerTutor.uploadMaterial);
router.post('/materials/pdf', allowRoles(ADVISOR), handlePdfUpload, peerTutor.uploadMaterialPdf);
router.get('/materials', allowRoles(ADVISOR), peerTutor.readMaterials);
router.post('/materials/:id/generate', allowRoles(ADVISOR), peerTutor.generateTest);
router.get('/tests', allowRoles(STUDENT, ADVISOR), peerTutor.readTests);
router.get('/tests/:id', allowRoles(STUDENT, ADVISOR), peerTutor.readTest);
router.put('/tests/:id', allowRoles(ADVISOR), peerTutor.editTest);
router.post('/tests/:id/approve', allowRoles(ADVISOR), peerTutor.approveDraftTest);
router.post('/tests/:id/attempts', allowRoles(STUDENT), peerTutor.createAttempt);
router.get('/attempts/me', allowRoles(STUDENT), peerTutor.readMyAttempts);
router.get('/attempts/:id/report', allowRoles(STUDENT, ADVISOR), peerTutor.readReport);

export default router;
