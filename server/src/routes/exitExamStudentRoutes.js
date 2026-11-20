import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { listMine } from '../controllers/exitExamStudentController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/', authenticate, allowRoles(ROLES.ADVISING_STUDENT), listMine);

export default router;
