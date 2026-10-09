import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: { type: String, enum: Object.values(ROLES), required: true },
    accountStatus: { type: String, enum: ['active', 'inactive'], default: 'active' },
    advisingStatus: { type: String, enum: ['active', 'removed'], default: 'active' },
    removedAt: { type: Date, default: null },
    removedBy: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  {
    timestamps: true,
    collection: 'users',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

userSchema.virtual('name').get(function () {
  return this.fullName;
});

export default mongoose.model('User', userSchema, 'users');
