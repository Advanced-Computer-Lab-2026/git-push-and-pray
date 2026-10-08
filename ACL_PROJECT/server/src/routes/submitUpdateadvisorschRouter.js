import { Router } from 'express';
import { updatePreferences } from '../controllers/submitUpdateadvisorschControllers.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.put('/', requireAuth, updatePreferences);

export default router;
