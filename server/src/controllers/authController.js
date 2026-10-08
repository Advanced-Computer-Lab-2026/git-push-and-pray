import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import { generateToken } from '../utils/token.js';
import { isValidGucEmail, validateRoleDomain } from '../utils/domainValidator.js';
import { env } from '../config/env.js';

/**
 * Handles user login with strict GUC institutional domain validation and role status verification.
 * 
 * Requirement 1 Acceptance Criteria:
 * - Pre-existing Credentials: No sign-up functionality; must already exist in DB.
 * - Domain Validation:
 *   - Staff/Admin: @guc.edu.eg
 *   - Students: @student.guc.edu.eg
 * - Account Status: Must be flagged as 'active'.
 * - Authentication: Secure JWT returned upon verification.
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // 1. Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Both GUC email and password are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 2. Validate GUC domain syntax
    // Explanatory note: Early rejection of non-GUC domains protects against unnecessary DB lookups
    if (!isValidGucEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email domain. Must be @student.guc.edu.eg or @guc.edu.eg.',
      });
    }

    // 3. Retrieve user record with passwordHash (which is excluded by default via select: false)
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

    // 4. Uniform 401 error response if user does not exist (prevents account enumeration attacks)
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // 5. Enforce role-domain consistency check
    const domainCheck = validateRoleDomain(user.email, user.role);
    if (!domainCheck.valid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // 6. Enforce Account Status check
    // Explanatory note: Inactive accounts must be explicitly rejected with 403 Forbidden
    if (user.accountStatus !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Please contact your coordinator or administrator.',
      });
    }

    // 7. Verify password hash using bcrypt
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // 8. Generate signed JWT containing essential authorization claims
    const token = generateToken({
      id: user._id,
      role: user.role,
      email: user.email,
    });

    // 9. Dispatch httpOnly cookie for secure browser session handling
    res.cookie('token', token, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    });

    // 10. Fetch student profile if applicable for rich client initialization
    let studentDetails = null;
    if (user.role === 'normal-student' || user.role === 'advising-student') {
      studentDetails = await StudentProfile.findOne({ user: user._id }).populate('advisor', 'fullName email');
    }

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        studentProfile: studentDetails || undefined,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Returns current authenticated session profile.
 */
export async function getMe(req, res, next) {
  try {
    const user = req.user;
    let studentDetails = null;
    if (user.role === 'normal-student' || user.role === 'advising-student') {
      studentDetails = await StudentProfile.findOne({ user: user._id }).populate('advisor', 'fullName email');
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        studentProfile: studentDetails || undefined,
      },
    });
  } catch (error) {
    return next(error);
  }
}
