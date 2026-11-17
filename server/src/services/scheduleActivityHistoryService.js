import WorkflowAction from '../models/WorkflowAction.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

const ACTIVITY_ACTIONS = Object.freeze(['processed', 'reopened']);
const ACTION_LABELS = Object.freeze({
  processed: 'Schedule processed',
  reopened: 'Schedule reopened',
});
const STAFF_ROLES = Object.freeze([ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDate(value, field, endOfDay = false) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new AppError(`${field} must be an ISO date or date-time.`, 400);
  const text = value.trim();
  if (!text) return undefined;

  if (DATE_ONLY.test(text)) {
    const date = new Date(`${text}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
      throw new AppError(`${field} must be a valid ISO date or date-time.`, 400);
    }
    if (endOfDay) date.setUTCHours(23, 59, 59, 999);
    return date;
  }

  if (!ISO_DATE_TIME.test(text)) throw new AppError(`${field} must be an ISO date or date-time.`, 400);
  const datePrefix = text.slice(0, 10);
  const datePart = new Date(`${datePrefix}T00:00:00.000Z`);
  const date = new Date(text);
  if (
    !Number.isFinite(datePart.getTime()) ||
    datePart.toISOString().slice(0, 10) !== datePrefix ||
    !Number.isFinite(date.getTime())
  ) {
    throw new AppError(`${field} must be a valid ISO date or date-time.`, 400);
  }
  return date;
}

function validateFilters(query) {
  const actionType = query.actionType;
  if (actionType !== undefined && !ACTIVITY_ACTIONS.includes(actionType)) {
    throw new AppError(`actionType must be one of: ${ACTIVITY_ACTIONS.join(', ')}.`, 400);
  }

  const startDate = parseDate(query.startDate, 'startDate');
  const endDate = parseDate(query.endDate, 'endDate', true);
  if (startDate && endDate && startDate > endDate) {
    throw new AppError('startDate must be on or before endDate.', 400);
  }

  let search;
  if (query.search !== undefined) {
    if (typeof query.search !== 'string') throw new AppError('search must be a string.', 400);
    search = query.search.trim();
    if (search.length > 120) throw new AppError('search must be at most 120 characters.', 400);
  }

  return { actionType, startDate, endDate, search };
}

function presentActivity(entry) {
  const profile = entry.studentProfile;
  const actor = entry.actor;
  const term = entry.term;
  return {
    id: String(entry._id),
    actionType: entry.action,
    actionLabel: ACTION_LABELS[entry.action],
    student: profile
      ? {
          id: String(profile._id),
          studentId: profile.studentId,
          studentType: profile.studentType,
          fullName: profile.user?.fullName ?? null,
        }
      : null,
    staffMember: actor
      ? {
          id: String(actor._id),
          fullName: actor.fullName,
          email: actor.email,
          role: actor.role,
        }
      : null,
    term: term
      ? {
          id: String(term._id),
          academicYear: term.academicYear,
          season: term.season,
        }
      : null,
    source: entry.source,
    occurredAt: entry.occurredAt,
  };
}

export async function listScheduleActivityHistory(query = {}) {
  const filters = validateFilters(query);
  const activityQuery = {
    action: filters.actionType ? filters.actionType : { $in: ACTIVITY_ACTIONS },
  };
  if (filters.startDate || filters.endDate) {
    activityQuery.occurredAt = {};
    if (filters.startDate) activityQuery.occurredAt.$gte = filters.startDate;
    if (filters.endDate) activityQuery.occurredAt.$lte = filters.endDate;
  }

  if (filters.search) {
    const expression = new RegExp(escapeRegex(filters.search), 'i');
    const [profiles, staff] = await Promise.all([
      StudentProfile.find({ studentId: expression }).select('_id').lean(),
      User.find({
        role: { $in: STAFF_ROLES },
        $or: [{ fullName: expression }, { email: expression }],
      })
        .select('_id')
        .lean(),
    ]);
    const profileIds = profiles.map(({ _id }) => _id);
    const staffIds = staff.map(({ _id }) => _id);
    if (profileIds.length === 0 && staffIds.length === 0) {
      return { activities: [], total: 0, actionTypes: ACTIVITY_ACTIONS };
    }
    activityQuery.$or = [
      ...(profileIds.length ? [{ studentProfile: { $in: profileIds } }] : []),
      ...(staffIds.length ? [{ actor: { $in: staffIds } }] : []),
    ];
  }

  const entries = await WorkflowAction.find(activityQuery)
    .sort({ occurredAt: -1, _id: -1 })
    .populate({ path: 'studentProfile', select: 'studentId studentType user', populate: { path: 'user', select: 'fullName' } })
    .populate({ path: 'actor', select: 'fullName email role' })
    .populate({ path: 'term', select: 'academicYear season' })
    .lean();
  const activities = entries.map(presentActivity);
  return { activities, total: activities.length, actionTypes: ACTIVITY_ACTIONS };
}

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  const spreadsheetSafeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${spreadsheetSafeText.replace(/"/g, '""')}"`;
}

function csvDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export async function exportScheduleActivityHistoryCsv(query = {}) {
  const { activities } = await listScheduleActivityHistory(query);
  const rows = [
    [
      'Date and time (ISO 8601)',
      'Student ID',
      'Student name',
      'Action',
      'Staff member',
      'GUC email',
      'Staff role',
      'Academic term',
    ],
    ...activities.map((activity) => [
      csvDateTime(activity.occurredAt),
      activity.student?.studentId,
      activity.student?.fullName,
      activity.actionLabel,
      activity.staffMember?.fullName || (activity.staffMember ? '' : 'Not recorded'),
      activity.staffMember?.email,
      activity.staffMember?.role?.replace(/-/g, ' '),
      [activity.term?.season, activity.term?.academicYear].filter(Boolean).join(' '),
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
  const fileDate = new Date().toISOString().slice(0, 10);
  return {
    csv,
    filename: `schedule-activity-history-${fileDate}.csv`,
  };
}
