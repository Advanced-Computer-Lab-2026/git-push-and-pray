import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const authService = {
  generateToken(user) {
    const secret = env.JWT_SECRET || 'fallback-secret-key-12345';
    return jwt.sign(
      { id: user._id, role: user.role, email: user.email },
      secret,
      { expiresIn: '1d' }
    );
  },

  verifyToken(token) {
    const secret = env.JWT_SECRET || 'fallback-secret-key-12345';
    try {
      return jwt.verify(token, secret);
    } catch (error) {
      return null;
    }
  }
};
