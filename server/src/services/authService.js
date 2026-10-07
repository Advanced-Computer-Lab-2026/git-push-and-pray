import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const authService = {
  generateToken(user) {
    return jwt.sign(
      { id: user._id, role: user.role, email: user.email },
      env.JWT_SECRET,
      { expiresIn: '1d' }
    );
  },

  verifyToken(token) {
    try {
      return jwt.verify(token, env.JWT_SECRET);
    } catch (error) {
      return null;
    }
  }
};
