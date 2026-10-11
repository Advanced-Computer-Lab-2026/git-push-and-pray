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
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    // Advisor membership in the advising system (Reqs 11, 12):
    // 'pending' = advisor account not added yet, 'active' = added, 'removed' = removed by a Coordinator.
    advisingStatus: {
      type: String,
      enum: ['pending', 'active', 'removed'],
      default: 'active',
    },
    removedAt: {
      type: Date,
      default: null,
    },
    removedBy: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    advisorEmail: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'users',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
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

export default mongoose.models.User || mongoose.model('User', userSchema, 'users');
