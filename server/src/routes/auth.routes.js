import { Router } from 'express';
import {
  login,
  getMe,
  forgotPassword,
  verifyOtp,
  resetPassword,
  logout,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = Router();

// Requirement 1: User Login
router.post('/login', login);

// Authenticated session validation
router.get('/me', authenticate, getMe);

// Requirement 2: Password Reset via OTP
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);

// Requirement 3: User Logout
router.post('/logout', logout);

export default router;
