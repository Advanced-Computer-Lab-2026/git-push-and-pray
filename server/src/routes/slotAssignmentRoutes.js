import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { assign, change, getDraft, getSlots, remove } from '../controllers/slotAssignmentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Reqs 75-78: Advisors and Coordinators manage slots in a student's draft schedule.
router.use(requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR));

router.get('/students/:studentId/draft', getDraft);
router.get('/students/:studentId/offerings/:offeringId/slots', getSlots);
router.post('/students/:studentId/offerings/:offeringId/slots', assign);
router.put('/students/:studentId/offerings/:offeringId/slots/:slotId', change);
router.delete('/students/:studentId/offerings/:offeringId/slots/:slotId', remove);

export default router;
