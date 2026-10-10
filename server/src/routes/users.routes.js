import { Router } from 'express';
import { getMyProfile, getUserProfileById } from '../controllers/userController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = Router();

// Requirement 4: View self profile (strict self-access via JWT identity)
router.get('/profile/me', authenticate, getMyProfile);

// Parameterized profile inspection with privacy authorization check
router.get('/:id/profile', authenticate, getUserProfileById);

export default router;
