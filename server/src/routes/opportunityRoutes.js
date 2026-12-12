import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import * as opportunities from '../controllers/opportunityController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

// Extracurricular opportunities: every student can join, the administrator manages them.
const router = Router();
const studentsOnly = allowRoles(ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT);
const adminOnly = allowRoles(ROLES.ADMINISTRATOR);

router.use(requireAuth);

// Students
router.get('/', studentsOnly, opportunities.readOpenOpportunities);
router.get('/sign-ups/me', studentsOnly, opportunities.readMySignups);
router.post('/sign-ups/:signupId/opt-out', studentsOnly, opportunities.optOutOfSignup);
router.get('/sign-ups/:signupId/certificate', studentsOnly, opportunities.downloadCertificate);
router.post('/:id/sign-ups', studentsOnly, opportunities.createSignup);

// Administrator
router.get('/manage', adminOnly, opportunities.readAllOpportunities);
router.post('/', adminOnly, opportunities.addOpportunity);
router.put('/:id', adminOnly, opportunities.editOpportunity);
router.get('/:id/sign-ups', adminOnly, opportunities.readOpportunitySignups);
router.post('/:id/completions', adminOnly, opportunities.decideOpportunityCompletions);

export default router;
