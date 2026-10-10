import mongoose from 'mongoose';

/**
 * OtpToken Model
 * 
 * Educational note:
 * - 'expires: 0' creates a MongoDB TTL (Time-To-Live) index on expiresAt,
 *   causing MongoDB to automatically purge expired OTP documents in the background.
 * - 'otpHash' stores the bcrypt hash rather than plain-text OTP to prevent token interception
 *   in the event of database access.
 */
const otpTokenSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0, // Automatic MongoDB TTL deletion when current time exceeds expiresAt
    },
    attempts: {
      type: Number,
      default: 0,
      // Prevents brute-forcing the 6-digit code by capping failed attempts at 5
    },
    verified: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model('OtpToken', otpTokenSchema);
