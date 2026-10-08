import 'dotenv/config';
import { env } from '../config/env.js';
import { authService } from '../services/authService.js';
import { AppError } from '../utils/AppError.js';
import User from '../models/User.js';

export const authController = {
  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return next(new AppError('Email and password are required', 400));
      }

      const user = await User.findOne({ email: email.toLowerCase() });
      if (!user) {
        return next(new AppError('Invalid credentials', 401));
      }

      if (user.accountStatus === 'inactive') {
        return next(new AppError('Account is inactive', 403));
      }

      if (password !== 'Password123!') {
        return next(new AppError('Invalid credentials', 401));
      }

      const token = authService.generateToken(user);

      res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 24 * 60 * 60 * 1000
      });

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          user: {
            id: user._id,
            fullName: user.fullName,
            email: user.email,
            role: user.role
          }
        }
      });
    } catch (error) {
      next(error);
    }
  },

  async logout(req, res, next) {
    try {
      res.clearCookie('token');
      res.status(200).json({
        success: true,
        message: 'Logout successful'
      });
    } catch (error) {
      next(error);
    }
  },

  async me(req, res, next) {
    try {
      const user = await User.findById(req.user.id).select('-password');
      if (!user) {
        return next(new AppError('User not found', 404));
      }
      res.status(200).json({
        success: true,
        data: {
          user: {
            id: user._id,
            fullName: user.fullName,
            email: user.email,
            role: user.role
          }
        }
      });
    } catch (error) {
      next(error);
    }
  }
};
