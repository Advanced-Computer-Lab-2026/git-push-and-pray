import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  addNonMandatory,
  getDraftSelection,
  removeDraftCourse,
  saveMandatorySelection,
} from '../controllers/mandatoryCourseSelectionController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 63: Advisors and Coordinators select mandatory courses for an advising student's draft schedule.
router.use(requireAuth, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR));

router.get('/:id/draft-selection', getDraftSelection);
router.put('/:id/draft-selection/mandatory', saveMandatorySelection);
router.post('/:id/draft-selection/non-mandatory', addNonMandatory);
router.delete('/:id/draft-selection/courses/:courseId', removeDraftCourse);

export default router;

