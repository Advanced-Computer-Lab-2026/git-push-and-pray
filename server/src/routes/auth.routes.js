import { Router } from 'express';
import { login, getMe } from '../controllers/authController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = Router();

// Requirement 1: User Login endpoint
router.post('/login', login);

// Authenticated session validation endpoint
router.get('/me', authenticate, getMe);

export default router;
