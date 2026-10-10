import express from 'express';
import { advisorController } from '../controllers/advisorStudentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = express.Router();

router.get('/students', requireAuth, allowRoles(ROLES.ADVISOR), advisorController.getAdvisingStudents);
router.get('/students/filter-options', requireAuth, allowRoles(ROLES.ADVISOR), advisorController.getFilterOptions);
router.get('/students/:studentId', requireAuth, allowRoles(ROLES.ADVISOR), advisorController.getStudentDetails);

export default router;
