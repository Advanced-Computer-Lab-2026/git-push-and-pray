import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createTemplate, getTemplateOptions } from '../controllers/scheduleTemplateController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
router.use(requireAuth, allowRoles(ROLES.COORDINATOR));
router.get('/options', getTemplateOptions);
router.post('/', createTemplate);
export default router;