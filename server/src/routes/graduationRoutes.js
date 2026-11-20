import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import * as plans from '../controllers/graduationPlanController.js';
import * as exams from '../controllers/exitExamRequestController.js';

const router = Router();

// Requirements 103-111: graduation plans and exit exams.
router.use(requireAuth);

const advisorOnly = allowRoles(ROLES.ADVISOR);
const staffOnly = allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR);
const coordinatorOnly = allowRoles(ROLES.COORDINATOR);

// --- Req 103 builder data: remaining courses, failed courses and next terms ---
router.get('/students/:studentId/remaining', advisorOnly, plans.remainingForStudent);

// --- Req 108: Advisor requests an exit exam for the single remaining failed course ---
router.post('/students/:studentId/exit-exam-requests', advisorOnly, exams.create);

// --- Reqs 103/106: create a plan (starts as a private draft) ---
router.post('/plans', advisorOnly, plans.create);

// --- Req 104: update a draft; Req 105: delete a draft; Req 107: submit ---
router.put('/plans/:id', advisorOnly, plans.update);
router.delete('/plans/:id', advisorOnly, plans.remove);
router.post('/plans/:id/submit', advisorOnly, plans.submit);

// --- Reqs 110/111: list and inspect plans (role-scoped inside the service) ---
router.get('/plans', staffOnly, plans.list);
router.get('/plans/:id', staffOnly, plans.getOne);

// --- Advisor's own exit-exam requests (tracked alongside their plans) ---
router.get('/exit-exam-requests/mine', advisorOnly, exams.listMine);

// --- Req 109: Coordinator reviews exit-exam requests ---
router.get('/exit-exam-requests', coordinatorOnly, exams.listAll);
router.post('/exit-exam-requests/:id/approve', coordinatorOnly, exams.approve);
router.post('/exit-exam-requests/:id/reject', coordinatorOnly, exams.reject);

export default router;
