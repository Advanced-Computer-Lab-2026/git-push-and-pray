import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { approve, getOne, listAll, reject } from '../controllers/mandatoryRemovalRequestController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Reqs 65-69: Coordinator views, searches, filters, inspects, and approves/rejects mandatory-course removal requests.
router.use(requireAuth, allowRoles(ROLES.COORDINATOR));

router.get('/', listAll);
router.get('/:id', getOne);
router.post('/:id/approve', approve);
router.post('/:id/reject', reject);

export default router;

