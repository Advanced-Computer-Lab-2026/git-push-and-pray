import { Router } from 'express';
import { getStudentById, getStudents, requireCoordinatorOrAdministrator } from '../controllers/studentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.route('/')
  .get(requireAuth, requireCoordinatorOrAdministrator, getStudents);

router.route('/:id')
  .get(requireAuth, requireCoordinatorOrAdministrator, getStudentById);

export default router;
