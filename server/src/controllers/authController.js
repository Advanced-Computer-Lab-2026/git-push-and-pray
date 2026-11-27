import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import OtpToken from '../models/OtpToken.js';
import { generateToken, verifyToken } from '../utils/token.js';
import { isValidGucEmail, validateRoleDomain } from '../utils/domainValidator.js';
import { mailService } from '../services/mailService.js';
import { env } from '../config/env.js';
import { presentProfileAdvisor } from '../utils/studentAdvisor.js';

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
    if (!isValidGucEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email domain. Must be @student.guc.edu.eg or @guc.edu.eg.',
      });
    }

    // 3. Retrieve user record with passwordHash
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

    // 4. Uniform 401 error response if user does not exist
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
      maxAge: 24 * 60 * 60 * 1000,
    });

    // 10. Fetch student profile if applicable
    let studentDetails = null;
    if (user.role === 'normal-student' || user.role === 'advising-student') {
      studentDetails = presentProfileAdvisor(
        await StudentProfile.findOne({ user: user._id }).populate('advisor', 'fullName email'),
        user.role,
      );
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
      studentDetails = presentProfileAdvisor(
        await StudentProfile.findOne({ user: user._id }).populate('advisor', 'fullName email'),
        user.role,
      );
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

/**
 * Requirement 2: Password Reset - Step 1: Dispatches a 6-digit OTP to the registered GUC email.
 */
export async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'GUC email address is required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 1. Domain format validation
    if (!isValidGucEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid GUC email domain. Must be @student.guc.edu.eg or @guc.edu.eg.',
      });
    }

    // 2. Account existence verification
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered user found with this email address.',
      });
    }

    if (user.accountStatus !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Cannot reset password: this account is deactivated.',
      });
    }

    // 3. Purge any stale OTP records for this email
    await OtpToken.deleteMany({ email: normalizedEmail });

    // 4. Generate 6-digit cryptographic OTP and hash it with bcrypt
    const rawOtp = mailService.generateOtp();
    const otpHash = await bcrypt.hash(rawOtp, 10);

    // 5. Save with a 10-minute expiry (600,000 ms)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await OtpToken.create({
      email: normalizedEmail,
      otpHash,
      expiresAt,
    });

    // 6. Dispatch email notification (and persist in-app mail for the user)
    await mailService.sendOtpEmail(normalizedEmail, rawOtp, user);

    return res.status(200).json({
      success: true,
      message: 'A 6-digit one-time password (OTP) has been sent to your GUC inbox. Valid for 10 minutes.',
      expiresAt,
      mailDispatch: {
        sender: 'GUC Identity & Access',
        recipient: normalizedEmail,
        subject: 'Your GUC Password Reset Verification Code (OTP)',
        otp: rawOtp,
        sentAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Requirement 2: Password Reset - Step 2: Validates the submitted OTP.
 */
export async function verifyOtp(req, res, next) {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and 6-digit OTP code are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Find active non-expired OTP record
    const otpRecord = await OtpToken.findOne({
      email: normalizedEmail,
      expiresAt: { $gt: new Date() },
    });

    if (!otpRecord) {
      return res.status(400).json({
        success: false,
        message: 'OTP has expired or was not requested. Please request a new code.',
      });
    }

    // Rate-limiting: maximum 5 failed attempts
    if (otpRecord.attempts >= 5) {
      await OtpToken.deleteOne({ _id: otpRecord._id });
      return res.status(429).json({
        success: false,
        message: 'Too many incorrect attempts. For security, please request a new OTP.',
      });
    }

    // Compare candidate OTP with stored bcrypt hash
    const isMatch = await bcrypt.compare(String(otp).trim(), otpRecord.otpHash);
    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = 5 - otpRecord.attempts;
      return res.status(400).json({
        success: false,
        message: `Incorrect OTP code. (${remaining} attempts remaining).`,
      });
    }

    // Mark verified and issue short-lived password reset token (15 mins)
    otpRecord.verified = true;
    await otpRecord.save();

    const resetToken = generateToken({
      email: normalizedEmail,
      purpose: 'password_reset',
    });

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully. You may now set a new password.',
      resetToken,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Requirement 2: Password Reset - Step 3: Updates the stored password credentials immediately.
 */
export async function resetPassword(req, res, next) {
  try {
    const { email, resetToken, newPassword } = req.body;

    if (!email || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email and new password are required.',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Verify reset authorization
    if (resetToken) {
      try {
        const decoded = verifyToken(resetToken);
        if (decoded.email !== normalizedEmail || decoded.purpose !== 'password_reset') {
          return res.status(401).json({
            success: false,
            message: 'Invalid or unauthorized password reset token.',
          });
        }
      } catch {
        return res.status(401).json({
          success: false,
          message: 'Reset authorization has expired. Please verify your OTP again.',
        });
      }
    } else {
      // Fallback: check if an OTP was marked as verified in DB
      const verifiedOtp = await OtpToken.findOne({
        email: normalizedEmail,
        verified: true,
        expiresAt: { $gt: new Date() },
      });
      if (!verifiedOtp) {
        return res.status(401).json({
          success: false,
          message: 'Please verify your OTP code before changing your password.',
        });
      }
    }

    // Retrieve user and update password hash
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found.',
      });
    }

    // Hash new password using bcrypt
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    user.passwordHash = newPasswordHash;
    await user.save();

    // Invalidate all OTP tokens for this email to prevent replay attacks
    await OtpToken.deleteMany({ email: normalizedEmail });

    // Record password update confirmation in the user's in-app Mails inbox
    try {
      await mailService.sendMail({
        recipient: {
          user: user._id,
          email: user.email,
          fullName: user.fullName || '',
          role: user.role || '',
        },
        sender: 'GUC Identity & Access',
        subject: 'Your GUC Password Has Been Updated',
        body: `Dear ${user.fullName || 'GUC User'},\n\nYour GUC Advising System password was successfully reset on ${new Date().toUTCString()}.\n\nIf you did not perform this action, please contact your Coordinator or Administrator immediately.\n\nGUC Identity & Access Management`,
        type: 'system',
        triggeredBy: { fullName: 'GUC Identity & Access' },
      });
    } catch (mailErr) {
      console.error('[Req 2] Failed to persist password reset confirmation mail:', mailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully. You can now log in with your new password.',
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Requirement 3: User Logout
 * 
 * Acceptance Criteria:
 * - Session Termination: Immediately clears active session cookie and authorization state.
 */
export async function logout(req, res, next) {
  try {
    // Explanatory note: Clearing the HTTP-only cookie invalidates server session access
    res.clearCookie('token', {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
    });

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully. Session terminated.',
    });
  } catch (error) {
    return next(error);
  }
}
