import mongoose from 'mongoose';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

const GUC_EMAIL = /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*guc\.edu\.eg$/i;

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const escapeRegex = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const requireGucEmail = (email) => {
  if (!GUC_EMAIL.test(email)) {
    throw new AppError('Enter a valid GUC email (e.g. name@guc.edu.eg or name@student.guc.edu.eg).', 400);
  }
};

const findByGucEmail = async (rawEmail) => {
  const email = normalizeEmail(rawEmail);
  requireGucEmail(email);
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }
  const escaped = escapeRegex(email);
  const user = await User.findOne({
    $or: [
      { email },
      { email: { $regex: new RegExp(`^\\s*${escaped}\\s*$`, 'i') } },
    ],
  }).select('fullName email role');
  if (!user) throw new AppError('No GUC account found for this email.', 404);
  return user;
};

export async function lookupAdvisor(req, res, next) {
  try {
    const user = await findByGucEmail(req.query.email);
    return success(res, { email: user.email, fullName: user.fullName, role: user.role }, 'Advisor candidate found');
  } catch (error) {
    next(error);
  }
}

export async function addAdvisor(req, res, next) {
  try {
    const user = await findByGucEmail(req.body?.email);
    if (user.role === ROLES.ADVISOR) {
      throw new AppError('This user is already an advisor.', 409);
    }
    user.role = ROLES.ADVISOR;
    await user.save();
    return success(
      res,
      { id: user._id, email: user.email, fullName: user.fullName, role: user.role },
      'Advisor added',
      201,
    );
  } catch (error) {
    next(error);
  }
}
