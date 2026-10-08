import { Router } from 'express';
import { updateAccountStatus } from '../controllers/userController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

router.patch('/:id/account-status', requireAuth, allowRoles(ROLES.ADMINISTRATOR), updateAccountStatus);

export default router;
