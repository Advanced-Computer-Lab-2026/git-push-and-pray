import express from 'express';
import { advisorController } from '../controllers/advisorController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = express.Router();

router.get('/students', requireAuth, allowRoles(ROLES.ADVISOR), advisorController.getAdvisingStudents);

export default router;
