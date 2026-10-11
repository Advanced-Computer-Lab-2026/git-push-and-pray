import { Router } from 'express';
import {
  createTerm,
  getTerms,
  getTermById,
  updateTerm,
  deleteTerm,
} from '../controllers/termController.js';
import { ROLES } from '../constants/roles.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];

// Every signed-in role reads terms (term pickers, deadlines); only Administrators change them.
router.route('/')
  .get(requireAuth, getTerms)
  .post(...administratorOnly, createTerm); // Req 16.0

router.route('/:id')
  .get(requireAuth, getTermById)
  .put(...administratorOnly, updateTerm)   // Req 17.0
  .delete(...administratorOnly, deleteTerm);

export default router;
