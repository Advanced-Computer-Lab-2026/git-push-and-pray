import mongoose from 'mongoose';
import AdvisorSchedulingPreference from '../models/submit_update_advisor_sch_pref.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

const VALID_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HARD_CONSTRAINTS = [
  'Mandatory courses',
  'Prerequisites',
  'Published offerings',
  'Capacity',
  'Timetable-clash rules',
  'Credit-hour limits',
  'Approved extra-hour rules',
];
const FORBIDDEN_CONSTRAINT_TEXT = [
  'mandatory courses',
  'prerequisites',
  'published offerings',
  'capacity',
  'timetable-clash rules',
  'credit-hour limits',
  'approved extra-hour rules',
];

const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');

const ensureNoConstraintConflict = (payload) => {
  const combinedText = [
    ...(Array.isArray(payload?.preferredGroups) ? payload.preferredGroups.map((item) => item?.label || item?.name || '').filter(Boolean) : []),
    ...(Array.isArray(payload?.desiredDaysOff) ? payload.desiredDaysOff.map((item) => item?.label || item?.name || '').filter(Boolean) : []),
    normalizeText(payload?.notes),
  ]
    .join(' ')
    .toLowerCase();

  const hasForbiddenText = FORBIDDEN_CONSTRAINT_TEXT.some((rule) => combinedText.includes(rule));
  if (hasForbiddenText) {
    throw new AppError(
      'Preferences cannot override mandatory courses, prerequisites, published offerings, capacity, timetable-clash rules, credit-hour limits, or approved extra-hour rules.',
      400,
    );
  }
};

const normalizeRankedItems = (items, labelName, allowDayNames = false) => {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      if (typeof item === 'string') {
        const value = normalizeText(item);
        if (!value) return null;
        return { label: value, priority: 1 };
      }

      if (!item || typeof item !== 'object') return null;

      const label = normalizeText(item.label ?? item.name ?? item.dayOfWeek);
      if (!label) return null;

      if (allowDayNames && !VALID_WEEKDAYS.includes(label)) {
        throw new AppError(`Invalid day-off entry: ${label}.`, 400);
      }

      const priority = Number(item.priority ?? 1);
      if (!Number.isFinite(priority) || priority < 1) {
        throw new AppError(`${labelName} priority must be a positive number.`, 400);
      }

      return { label, priority };
    })
    .filter(Boolean);
};

export const validateSlot = (slot) => {
  if (!slot || typeof slot !== 'object') {
    throw new AppError('Each preferred slot must be an object.', 400);
  }

  const dayOfWeek = normalizeText(slot.dayOfWeek);
  const startTime = normalizeText(slot.startTime);
  const endTime = normalizeText(slot.endTime);

  if (!VALID_WEEKDAYS.includes(dayOfWeek)) {
    throw new AppError('Preferred slots require a valid weekday.', 400);
  }

  if (!startTime || !endTime) {
    throw new AppError('Each preferred slot requires a start and end time.', 400);
  }

  if (startTime >= endTime) {
    throw new AppError('Each preferred slot must end after it starts.', 400);
  }

  const priority = Number(slot.priority ?? 1);
  if (!Number.isFinite(priority) || priority < 1) {
    throw new AppError('Each preferred slot must have a valid priority.', 400);
  }

  return {
    dayOfWeek,
    startTime,
    endTime,
    isAvailable: slot.isAvailable !== false,
    priority,
  };
};

export const parsePreferencePayload = (body) => {
  const preferredSlots = Array.isArray(body?.preferredSlots) ? body.preferredSlots : [];

  if (preferredSlots.length === 0) {
    throw new AppError('At least one preferred slot is required.', 400);
  }

  const preferredGroups = normalizeRankedItems(body?.preferredGroups, 'Preferred group');
  const desiredDaysOff = normalizeRankedItems(body?.desiredDaysOff, 'Desired day-off', true);
  const notes = normalizeText(body?.notes);

  const payload = {
    preferredSlots: preferredSlots.map(validateSlot),
    preferredGroups,
    desiredDaysOff,
    notes,
    status: body?.status === 'draft' ? 'draft' : 'submitted',
    hardConstraints: Array.isArray(body?.hardConstraints) && body.hardConstraints.length > 0 ? body.hardConstraints : HARD_CONSTRAINTS,
  };

  const preferredDays = new Set(payload.preferredSlots.map((slot) => slot.dayOfWeek));
  const conflictingDayOff = payload.desiredDaysOff.find((dayOff) => preferredDays.has(dayOff.label));
  if (conflictingDayOff) {
    throw new AppError(
      `${conflictingDayOff.label} cannot be both a preferred day and a desired day off.`,
      400,
    );
  }

  ensureNoConstraintConflict(payload);
  return payload;
};

export const readAdvisorId = (req) => {
  const advisorId = req.body?.advisorId || req.query?.advisorId || req.params?.advisorId || req.user?._id || req.user?.id;

  if (!advisorId) {
    throw new AppError('Advisor is required.', 400);
  }

  if (!mongoose.isValidObjectId(String(advisorId))) {
    throw new AppError('Advisor id is invalid.', 400);
  }

  return String(advisorId);
};

export const ensureAdvisorExists = async (advisorId) => {
  const advisor = await User.findById(advisorId).select('_id role fullName email');

  if (!advisor) {
    throw new AppError('Advisor not found.', 404);
  }

  if (advisor.role !== ROLES.ADVISOR && advisor.role !== ROLES.COORDINATOR) {
    throw new AppError('The selected user is not an advisor.', 400);
  }

  return advisor;
};

export const submitAdvisorSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const advisorId = readAdvisorId(req);
  const payload = parsePreferencePayload(req.body);
  await ensureAdvisorExists(advisorId);

  const existing = await AdvisorSchedulingPreference.findOne({ advisor: advisorId });

  if (existing) {
    existing.preferredSlots = payload.preferredSlots;
    existing.preferredGroups = payload.preferredGroups;
    existing.desiredDaysOff = payload.desiredDaysOff;
    existing.notes = payload.notes;
    existing.status = payload.status;
    existing.hardConstraints = payload.hardConstraints;
    await existing.save();
    return { data: existing, message: 'Advisor scheduling preference updated successfully', statusCode: 200 };
  }

  const created = await AdvisorSchedulingPreference.create({
    advisor: advisorId,
    preferredSlots: payload.preferredSlots,
    preferredGroups: payload.preferredGroups,
    desiredDaysOff: payload.desiredDaysOff,
    notes: payload.notes,
    status: payload.status,
    hardConstraints: payload.hardConstraints,
  });

  return { data: created, message: 'Advisor scheduling preference submitted successfully', statusCode: 201 };
};

export const listAdvisorSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const filter = {};
  if (req.query?.advisorId) filter.advisor = req.query.advisorId;

  const preferences = await AdvisorSchedulingPreference.find(filter)
    .populate('advisor', 'fullName email role')
    .sort({ updatedAt: -1 });

  return { data: preferences, message: 'Advisor scheduling preferences retrieved successfully', statusCode: 200 };
};

export const getAdvisorSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const preference = await AdvisorSchedulingPreference.findById(req.params.id)
    .populate('advisor', 'fullName email role');

  if (!preference) {
    throw new AppError('Advisor scheduling preference not found.', 404);
  }

  return { data: preference, message: 'Advisor scheduling preference retrieved successfully', statusCode: 200 };
};

export const updateAdvisorSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const preference = await AdvisorSchedulingPreference.findById(req.params.id);

  if (!preference) {
    throw new AppError('Advisor scheduling preference not found.', 404);
  }

  const payload = parsePreferencePayload({ ...preference.toObject(), ...req.body });
  const advisorId = req.body?.advisorId || String(preference.advisor);

  await ensureAdvisorExists(advisorId);
  preference.advisor = advisorId;
  preference.preferredSlots = payload.preferredSlots;
  preference.preferredGroups = payload.preferredGroups;
  preference.desiredDaysOff = payload.desiredDaysOff;
  preference.notes = payload.notes;
  preference.status = payload.status;
  preference.hardConstraints = payload.hardConstraints;
  await preference.save();

  return { data: preference, message: 'Advisor scheduling preference updated successfully', statusCode: 200 };
};
