import { findUserByEmail } from '../services/studentDirectoryService.js';
import { serializeUser, signToken, verifyPassword } from '../services/authService.js';
import { success, errorResponse } from '../utils/apiResponse.js';

export async function login(req, res) {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return errorResponse(res, 'Email and password are required.', 400);
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return errorResponse(res, 'Invalid email or password.', 401);
    }

    if (user.accountStatus !== 'active') {
      return errorResponse(res, 'Account is inactive. Please contact an administrator.', 401);
    }

    if (!verifyPassword(user, password)) {
      return errorResponse(res, 'Invalid email or password.', 401);
    }

    const token = signToken({
      id: user._id || user.id,
      email: user.email,
      role: user.role,
    });

    return success(res, {
      token,
      user: serializeUser(user),
    }, 'Login successful.');
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to sign in.', 500);
  }
}

export async function getCurrentUser(req, res) {
  try {
    const user = req.user;
    if (!user) {
      return errorResponse(res, 'Authentication required.', 401);
    }

    return success(res, {
      user,
    }, 'Current user retrieved successfully.');
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to load current user.', 500);
  }
}
