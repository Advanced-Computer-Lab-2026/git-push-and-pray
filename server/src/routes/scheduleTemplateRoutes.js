import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { assignStudent, createTemplate, getTemplate, getTemplateOptions, listEligibleStudents, listTemplates, updateTemplate } from '../controllers/scheduleTemplateController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
router.use(requireAuth, allowRoles(ROLES.COORDINATOR));
router.get('/options', getTemplateOptions);
router.post('/', createTemplate);
router.get('/', listTemplates);
router.get('/:id', getTemplate);
router.put('/:id', updateTemplate);
router.get('/:id/students', listEligibleStudents);
router.post('/:id/assign', assignStudent);
export default router;