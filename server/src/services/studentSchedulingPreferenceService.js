import mongoose from 'mongoose';
import StudentSchedulingPreference from '../models/StudentSchedulingPreference.js';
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
  const preferredGroups = normalizeRankedItems(body?.preferredGroups, 'Preferred group');
  const desiredDaysOff = normalizeRankedItems(body?.desiredDaysOff, 'Desired day-off', true);
  const notes = normalizeText(body?.notes);
  const notesPriority = Number(body?.notesPriority ?? 1);

  if (!Number.isFinite(notesPriority) || notesPriority < 1) {
    throw new AppError('Notes priority must be a positive number.', 400);
  }

  const payload = {
    preferredSlots: preferredSlots.map(validateSlot),
    preferredGroups,
    desiredDaysOff,
    notes,
    notesPriority,
    status: body?.status === 'draft' ? 'draft' : 'submitted',
    hardConstraints: Array.isArray(body?.hardConstraints) && body.hardConstraints.length > 0 ? body.hardConstraints : HARD_CONSTRAINTS,
  };

  const rankedItems = [
    ...payload.preferredSlots,
    ...payload.preferredGroups,
    ...payload.desiredDaysOff,
    ...(payload.notes ? [{ priority: payload.notesPriority }] : []),
  ];
  if (rankedItems.length === 0) {
    throw new AppError('Add at least one scheduling preference before saving.', 400);
  }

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

export const readStudentId = (req) => {
  const studentId = req.user?._id || req.user?.id;

  if (!studentId) {
    throw new AppError('Could not identify the logged-in user. Please sign in again.', 401);
  }

  if (!mongoose.isValidObjectId(String(studentId))) {
    throw new AppError('Student id is invalid.', 400);
  }

  return String(studentId);
};

export const ensureStudentExists = async (studentId) => {
  const student = await User.findById(studentId).select('_id role fullName email');

  if (!student) {
    throw new AppError('Student not found.', 404);
  }

  if (student.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('The logged-in user is not an advising student.', 403);
  }

  return student;
};

export const submitStudentSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const studentId = readStudentId(req);
  const payload = parsePreferencePayload(req.body);
  await ensureStudentExists(studentId);

  const existing = await StudentSchedulingPreference.findOne({ student: studentId });

  if (existing) {
    existing.preferredSlots = payload.preferredSlots;
    existing.preferredGroups = payload.preferredGroups;
    existing.desiredDaysOff = payload.desiredDaysOff;
    existing.notes = payload.notes;
    existing.notesPriority = payload.notesPriority;
    existing.status = payload.status;
    existing.hardConstraints = payload.hardConstraints;
    await existing.save();
    return { data: existing, message: 'Student scheduling preference updated successfully', statusCode: 200 };
  }

  const created = await StudentSchedulingPreference.create({
    student: studentId,
    preferredSlots: payload.preferredSlots,
    preferredGroups: payload.preferredGroups,
    desiredDaysOff: payload.desiredDaysOff,
    notes: payload.notes,
    notesPriority: payload.notesPriority,
    status: payload.status,
    hardConstraints: payload.hardConstraints,
  });

  return { data: created, message: 'Student scheduling preference submitted successfully', statusCode: 201 };
};

export const listStudentSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const studentId = readStudentId(req);
  await ensureStudentExists(studentId);
  const filter = { student: studentId };

  const preferences = await StudentSchedulingPreference.find(filter)
    .populate('student', 'fullName email role')
    .sort({ updatedAt: -1 });

  return { data: preferences, message: 'Student scheduling preferences retrieved successfully', statusCode: 200 };
};

export const getStudentSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const studentId = readStudentId(req);
  await ensureStudentExists(studentId);
  const preference = await StudentSchedulingPreference.findOne({ _id: req.params.id, student: studentId })
    .populate('student', 'fullName email role');

  if (!preference) {
    throw new AppError('Student scheduling preference not found.', 404);
  }

  return { data: preference, message: 'Student scheduling preference retrieved successfully', statusCode: 200 };
};

export const updateStudentSchPref = async (req) => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const studentId = readStudentId(req);
  await ensureStudentExists(studentId);
  const preference = await StudentSchedulingPreference.findOne({ _id: req.params.id, student: studentId });

  if (!preference) {
    throw new AppError('Student scheduling preference not found.', 404);
  }

  const payload = parsePreferencePayload({ ...preference.toObject(), ...req.body });

  preference.student = studentId;
  preference.preferredSlots = payload.preferredSlots;
  preference.preferredGroups = payload.preferredGroups;
  preference.desiredDaysOff = payload.desiredDaysOff;
  preference.notes = payload.notes;
  preference.notesPriority = payload.notesPriority;
  preference.status = payload.status;
  preference.hardConstraints = payload.hardConstraints;
  await preference.save();

  return { data: preference, message: 'Student scheduling preference updated successfully', statusCode: 200 };
};
