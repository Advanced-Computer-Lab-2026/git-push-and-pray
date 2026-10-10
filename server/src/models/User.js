import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      // Explanatory note: Emails are lowercased and trimmed to guarantee uniform uniqueness
      // across GUC student and staff domains, preventing account duplication via casing.
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
    },
    accountStatus: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      // Explanatory note: Only users with 'active' status are permitted to authenticate,
      // satisfying Requirement 1 acceptance criteria for deactivated account prevention.
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
      // Explanatory note: select: false guarantees that password hashes are NEVER exposed
      // in standard Mongoose queries or returned in API responses unless explicitly requested via .select('+passwordHash').
    },
  },
  { timestamps: true }
);

/**
 * Compares an incoming plain-text candidate password against the stored bcrypt hash.
 * @param {string} candidatePassword - Plain text password provided by the user during login.
 * @returns {Promise<boolean>} True if matching, false otherwise.
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.passwordHash) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export default mongoose.model('User', userSchema);
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: { type: String, enum: Object.values(ROLES), required: true },
    accountStatus: { type: String, enum: ['active', 'inactive'], default: 'active' },
    advisingStatus: { type: String, enum: ['active', 'removed'], default: 'active' },
    removedAt: { type: Date, default: null },
    removedBy: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, collection: 'users' }
);
export default mongoose.model('User', userSchema, 'users');
