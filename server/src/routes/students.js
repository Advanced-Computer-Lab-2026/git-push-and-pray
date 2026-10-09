import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { listStudents } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  listStudents,
);

export default router;
