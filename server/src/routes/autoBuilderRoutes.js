import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  postAcceptAutoSchedule,
  postMoveProposalSlot,
  postProposeAutoSchedule,
} from '../controllers/autoBuilderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR));

router.post('/:studentId/propose', postProposeAutoSchedule);
router.post('/:studentId/move-slot', postMoveProposalSlot);
router.post('/:studentId/accept', postAcceptAutoSchedule);

export default router;
