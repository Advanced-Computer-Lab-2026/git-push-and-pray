import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

export async function SubmitOrupdateAdvisorSchedule(userId, { termId, preferences } = {}) {
  // Point 57 is the advising student's preference submission, so identify the student by their authenticated user.
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('A valid authenticated user is required.', 400);
  }

  const user = await User.findById(userId).select('role').lean();
  if (!user) {
    throw new AppError('User not found.', 404);
  }
  if (user.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Only an advising student can update scheduling preferences.', 403);
  }

  const student = await StudentProfile.findOne({ user: user._id }).select('_id').lean();
  if (!student) {
    throw new AppError('Student profile not found.', 404);
  }

  // Preferences belong to a term and may only be changed before that term's advising deadline.
  if (!mongoose.Types.ObjectId.isValid(termId)) {
    throw new AppError('A valid termId is required.', 400);
  }
  const term = await AcademicTerm.findById(termId).select('dates.advisingDeadline').lean();
  if (!term) {
    throw new AppError('Academic term not found.', 404);
  }
  const deadline = term.dates?.advisingDeadline;
  if (!deadline || Number.isNaN(new Date(deadline).getTime())) {
    throw new AppError('The academic term has no valid advising deadline configured.', 500);
  }
  if (Date.now() >= new Date(deadline).getTime()) {
    throw new AppError('The advising deadline has passed; preferences can no longer be changed.', 400);
  }

  // Normalize and validate the optional preference categories and their priority order.
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
    throw new AppError('Preferences must be provided as an object.', 400);
  }

  const preferenceKeys = [
    'preferredDays',
    'avoidedDays',
    'preferredTimeRanges',
    'avoidedTimeRanges',
    'preferredGroups',
    'desiredDaysOff',
  ];
  const allowedKeys = new Set([...preferenceKeys, 'priorityOrder', 'note']);
  const unknownKeys = Object.keys(preferences).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length > 0) {
    throw new AppError(`Unsupported preference field(s): ${unknownKeys.join(', ')}.`, 400);
  }

  const normalized = {};
  for (const key of ['preferredDays', 'avoidedDays', 'preferredGroups', 'desiredDaysOff']) {
    const values = preferences[key] ?? [];
    if (!Array.isArray(values) || values.some((value) => typeof value !== 'string' || !value.trim())) {
      throw new AppError(`${key} must be an array of non-empty strings.`, 400);
    }
    normalized[key] = [...new Set(values.map((value) => value.trim()))];
  }

  // Time ranges must use 24-hour HH:mm values and have a start earlier than their end.
  for (const key of ['preferredTimeRanges', 'avoidedTimeRanges']) {
    const ranges = preferences[key] ?? [];
    if (!Array.isArray(ranges)) {
      throw new AppError(`${key} must be an array.`, 400);
    }
    normalized[key] = ranges.map((range) => {
      if (!range || typeof range !== 'object' || Array.isArray(range)) {
        throw new AppError(`${key} entries must contain startTime and endTime.`, 400);
      }
      const { startTime, endTime } = range;
      const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
      if (!validTime(startTime) || !validTime(endTime) || startTime >= endTime) {
        throw new AppError(`${key} entries must have valid times with startTime before endTime.`, 400);
      }
      return { startTime, endTime };
    });
  }

  const priorityOrder = preferences.priorityOrder ?? [];
  if (
    !Array.isArray(priorityOrder) ||
    priorityOrder.some((key) => !preferenceKeys.includes(key)) ||
    new Set(priorityOrder).size !== priorityOrder.length
  ) {
    throw new AppError('priorityOrder must list unique supported preference fields.', 400);
  }
  normalized.priorityOrder = priorityOrder;

  if (preferences.note !== undefined && typeof preferences.note !== 'string') {
    throw new AppError('note must be a string when provided.', 400);
  }
  normalized.note = preferences.note?.trim() ?? '';

  // Preferences guide later schedule creation; they do not override clashes, course rules, capacity, or credit-hour limits.
  const submittedAt = new Date();
  const termKey = new mongoose.Types.ObjectId(termId).toString();

  // StudentProfile has no declared preference field yet, so use one atomic collection update without changing other files.
  const result = await StudentProfile.collection.updateOne(
    { _id: student._id },
    {
      $set: {
        [`schedulingPreferencesByTerm.${termKey}`]: {
          term: new mongoose.Types.ObjectId(termId),
          preferences: normalized,
          submittedAt,
        },
      },
    },
  );
  if (result.matchedCount !== 1) {
    throw new AppError('Student profile could not be updated.', 404);
  }

  return { studentProfileId: student._id, termId: term._id, preferences: normalized, submittedAt };
}



