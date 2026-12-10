import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { deleteSession, getSession, getStatus, postMessage } from '../controllers/chatController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { chatRateLimit } from '../middleware/chatRateLimit.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

// Feature 2: "Ask the Advisor" chatbot for advising students (read-only, own records only).
const router = Router();

router.use(authenticate, allowRoles(ROLES.ADVISING_STUDENT));

router.get('/status', getStatus);
router.post('/', chatRateLimit, postMessage);
router.get('/:sessionId', getSession);
router.delete('/:sessionId', deleteSession);

export default router;
