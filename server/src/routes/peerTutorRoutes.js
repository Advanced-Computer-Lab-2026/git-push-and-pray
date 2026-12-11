import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import * as peerTutor from '../controllers/peerTutorController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

// Peer Tutor Program. Students are advising students (they have transcripts and wallets).
const router = Router();
const STUDENT = ROLES.ADVISING_STUDENT;
const ADVISOR = ROLES.ADVISOR;
const ADMIN = ROLES.ADMINISTRATOR;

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
router.get('/courses', allowRoles(STUDENT), peerTutor.readTutorCourses);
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

export default router;
