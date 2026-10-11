import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentProfile from '../models/StudentProfile.js';
import SchedulingPreference from '../models/view_advisor_schedule_model.js';
import LegacyStudentSchedulingPreference from '../models/StudentSchedulingPreference.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

/**
 * Requirement 57: an Advising Student submits or updates scheduling preferences for a term,
 * before that term's advising deadline. Requirement 58 reads the same records, so what the
 * student saves is exactly what the Advisor or Coordinator sees.
 *
 * One record per student and term holds a priority-ordered list. Each priority may combine
 * preferred / avoided days, preferred / avoided time ranges, preferred groups, desired days
 * off and a note.
 */

export const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NOTE_LENGTH = 1000;
const FORBIDDEN_CONSTRAINT_TEXT = [
  'mandatory courses',
  'prerequisites',
  'published offerings',
  'capacity',
  'timetable-clash rules',
  'credit-hour limits',
  'approved extra-hour rules',
];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function dayList(values, label, position) {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new AppError(`Priority ${position}: ${label} must be a list.`, 400);
  const days = [...new Set(values.map(text).filter(Boolean))];
  const invalid = days.find((day) => !WEEKDAYS.includes(day));
  if (invalid) throw new AppError(`Priority ${position}: "${invalid}" is not a valid day.`, 400);
  return days;
}

function timeRanges(values, label, position) {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new AppError(`Priority ${position}: ${label} must be a list.`, 400);
  return values.map((range) => {
    const start = text(range?.start);
    const end = text(range?.end);
    if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end) || start >= end) {
      throw new AppError(`Priority ${position}: each ${label} entry needs a start time before its end time (HH:mm).`, 400);
    }
    return { start, end };
  });
}

/**
 * Validates and normalises a preference submission.
 * @param {{ preferences: Array<object> }} body
 * @returns {Array<object>} preferences ordered and renumbered by priority (1 = highest)
 */
export function parsePreferencePayload(body) {
  const entries = body?.preferences;
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new AppError('Add at least one scheduling preference before saving.', 400);
  }

  const parsed = entries.map((entry, index) => {
    const position = index + 1;
    if (!entry || typeof entry !== 'object') {
      throw new AppError(`Priority ${position}: provide the preference details.`, 400);
    }
    const priority = Number(entry.priority ?? position);
    if (!Number.isInteger(priority) || priority < 1) {
      throw new AppError(`Priority ${position}: priority must be a positive whole number.`, 400);
    }

    const preference = {
      priority,
      preferredDays: dayList(entry.preferredDays, 'preferred days', position),
      avoidedDays: dayList(entry.avoidedDays, 'avoided days', position),
      preferredTimeRanges: timeRanges(entry.preferredTimeRanges, 'preferred time range', position),
      avoidedTimeRanges: timeRanges(entry.avoidedTimeRanges, 'avoided time range', position),
      preferredGroups: Array.isArray(entry.preferredGroups)
        ? [...new Set(entry.preferredGroups.map(text).filter(Boolean))]
        : [],
      desiredDaysOff: dayList(entry.desiredDaysOff, 'desired days off', position),
      note: text(entry.note),
    };

    if (preference.note.length > MAX_NOTE_LENGTH) {
      throw new AppError(`Priority ${position}: the note cannot exceed ${MAX_NOTE_LENGTH} characters.`, 400);
    }
    const bothWays = preference.preferredDays.find((day) => preference.avoidedDays.includes(day));
    if (bothWays) {
      throw new AppError(`Priority ${position}: ${bothWays} cannot be both preferred and avoided.`, 400);
    }
    const isEmpty = !preference.note && [
      'preferredDays', 'avoidedDays', 'preferredTimeRanges', 'avoidedTimeRanges', 'preferredGroups', 'desiredDaysOff',
    ].every((field) => preference[field].length === 0);
    if (isEmpty) throw new AppError(`Priority ${position}: add at least one preference.`, 400);

    return preference;
  });

  const priorities = parsed.map(({ priority }) => priority);
  if (new Set(priorities).size !== priorities.length) {
    throw new AppError('Each preference must have a different priority.', 400);
  }

  // A day cannot be wanted as a study day and as a day off at the same time.
  const preferredDays = new Set(parsed.flatMap((preference) => preference.preferredDays));
  const conflictingDayOff = parsed.flatMap((preference) => preference.desiredDaysOff).find((day) => preferredDays.has(day));
  if (conflictingDayOff) {
    throw new AppError(`${conflictingDayOff} cannot be both a preferred day and a desired day off.`, 400);
  }

  // Preferences are guidance only and cannot override academic or scheduling rules.
  const freeText = parsed.flatMap((preference) => [preference.note, ...preference.preferredGroups]).join(' ').toLowerCase();
  if (FORBIDDEN_CONSTRAINT_TEXT.some((rule) => freeText.includes(rule))) {
    throw new AppError(
      'Preferences cannot override mandatory courses, prerequisites, published offerings, capacity, timetable-clash rules, credit-hour limits, or approved extra-hour rules.',
      400,
    );
  }

  return parsed
    .sort((first, second) => first.priority - second.priority)
    .map((preference, index) => ({ ...preference, priority: index + 1 }));
}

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

const ensureConnected = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }
};

async function findOwnProfile(req) {
  const userId = readStudentId(req);
  const profile = await StudentProfile.findOne({ user: userId }).populate('user', 'role');
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Only advising students have scheduling preferences.', 403);
  }
  return profile;
}

const isAdvisingOpen = (term, now = new Date()) =>
  Boolean(term?.dates?.advisingDeadline) && now <= new Date(term.dates.advisingDeadline);

const presentTerm = (term) => ({
  _id: term._id,
  academicYear: term.academicYear,
  season: term.season,
  advisingDeadline: term.dates?.advisingDeadline ?? null,
  isOpen: isAdvisingOpen(term),
});

async function findTerm(termId) {
  if (!mongoose.isValidObjectId(String(termId || ''))) {
    throw new AppError('A valid termId is required.', 400);
  }
  const term = await AcademicTerm.findById(termId).lean();
  if (!term) throw new AppError('Academic term not found.', 404);
  return term;
}

const presentRecord = (term, record) => ({
  term: presentTerm(term),
  preferences: [...(record?.preferences ?? [])].sort((first, second) => first.priority - second.priority),
  lastUpdatedAt: record?.updatedAt ?? null,
});

/** Terms the student can still plan for (not finished), newest first, with their advising deadline. */
export async function listPreferenceTerms(req) {
  ensureConnected();
  await findOwnProfile(req);
  const terms = await AcademicTerm.find({ 'dates.termEnd': { $gte: new Date() } })
    .sort({ 'dates.termStart': 1 })
    .lean();
  return { data: terms.map(presentTerm), message: 'Preference terms retrieved successfully', statusCode: 200 };
}

/** The student's saved preferences for one term (empty list when none were submitted). */
export async function getMyPreferences(req) {
  ensureConnected();
  const profile = await findOwnProfile(req);
  const term = await findTerm(req.query?.termId);
  const record = await SchedulingPreference.findOne({ student: profile._id, term: term._id }).lean();
  return {
    data: presentRecord(term, record),
    message: record ? 'Scheduling preferences retrieved successfully' : 'No scheduling preferences submitted for this term',
    statusCode: 200,
  };
}

/** Submits or replaces the student's preferences for a term, before its advising deadline. */
export async function saveMyPreferences(req) {
  ensureConnected();
  const preferences = parsePreferencePayload(req.body);
  const profile = await findOwnProfile(req);
  const term = await findTerm(req.body?.termId);

  if (!isAdvisingOpen(term)) {
    throw new AppError('The advising deadline for this term has passed. Preferences can no longer be changed.', 403);
  }

  const existing = await SchedulingPreference.findOne({ student: profile._id, term: term._id });
  const record = existing || new SchedulingPreference({ student: profile._id, term: term._id });
  record.preferences = preferences;
  await record.save();

  return {
    data: presentRecord(term, record.toObject()),
    message: existing ? 'Scheduling preferences updated successfully' : 'Scheduling preferences submitted successfully',
    statusCode: existing ? 200 : 201,
  };
}

/**
 * Startup migration: preferences saved in the earlier per-student format (no term) are copied
 * into the per-term format for the term in progress (or the latest term). Old records are kept.
 */
export async function migrateLegacyStudentPreferences() {
  const legacy = await LegacyStudentSchedulingPreference.find({}).lean();
  if (legacy.length === 0) return 0;

  const now = new Date();
  const term =
    (await AcademicTerm.findOne({ 'dates.termStart': { $lte: now }, 'dates.termEnd': { $gte: now } }).lean()) ||
    (await AcademicTerm.findOne({}).sort({ 'dates.termStart': -1 }).lean());
  if (!term) return 0;

  let migrated = 0;
  for (const old of legacy) {
    const profile = await StudentProfile.findOne({ user: old.student }).select('_id').lean();
    if (!profile || (await SchedulingPreference.exists({ student: profile._id, term: term._id }))) continue;

    const byPriority = new Map();
    const entry = (priority) => {
      const rank = Number(priority) || 1;
      if (!byPriority.has(rank)) {
        byPriority.set(rank, {
          priority: rank, preferredDays: [], avoidedDays: [], preferredTimeRanges: [],
          avoidedTimeRanges: [], preferredGroups: [], desiredDaysOff: [], note: '',
        });
      }
      return byPriority.get(rank);
    };
    for (const slot of old.preferredSlots || []) {
      const target = entry(slot.priority);
      const range = { start: slot.startTime, end: slot.endTime };
      if (slot.isAvailable === false) {
        target.avoidedDays.push(slot.dayOfWeek);
        target.avoidedTimeRanges.push(range);
      } else {
        target.preferredDays.push(slot.dayOfWeek);
        target.preferredTimeRanges.push(range);
      }
    }
    for (const group of old.preferredGroups || []) entry(group.priority).preferredGroups.push(group.label);
    for (const day of old.desiredDaysOff || []) entry(day.priority).desiredDaysOff.push(day.label);
    if (old.notes) entry(old.notesPriority).note = old.notes;

    const preferences = [...byPriority.values()]
      .sort((first, second) => first.priority - second.priority)
      .map((preference, index) => ({
        ...preference,
        priority: index + 1,
        preferredDays: [...new Set(preference.preferredDays)],
        avoidedDays: [...new Set(preference.avoidedDays)],
      }));
    if (preferences.length === 0) continue;

    await SchedulingPreference.create({ student: profile._id, term: term._id, preferences });
    migrated += 1;
  }
  return migrated;
}
