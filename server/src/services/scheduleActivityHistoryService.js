import mongoose from 'mongoose';
import ScheduleActivityHistory from '../models/ScheduleActivityHistory.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

const ACTIONS = ['Processed', 'Reopened'];
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;

export async function recordScheduleActivity({ target, schedule, action, actorId, reopeningReason = null }) {
  if (!ACTIONS.includes(action)) throw new AppError('Schedule activity action is invalid.', 400);
  if (action === 'Reopened' && !String(reopeningReason || '').trim()) {
    throw new AppError('A reopening reason is required in schedule history.', 400);
  }
  if (!mongoose.isValidObjectId(actorId)) throw new AppError('Authenticated staff member is missing.', 401);

  const staff = await User.findById(actorId).select('fullName email role').lean();
  if (!staff || ![ROLES.ADVISOR, ROLES.COORDINATOR].includes(staff.role)) {
    throw new AppError('The schedule action must be recorded with an Advisor or Coordinator account.', 400);
  }

  return ScheduleActivityHistory.create({
    schedule: schedule._id,
    term: schedule.term,
    student: target.profile._id,
    studentId: target.profile.studentId,
    studentName: target.user.fullName,
    action,
    scheduleVersion: schedule.activityVersion,
    staffMember: staff._id,
    staffFullName: staff.fullName,
    staffEmail: staff.email,
    staffRole: staff.role === ROLES.ADVISOR ? 'Advisor' : 'Coordinator',
    timestamp: new Date(),
    reopeningReason: action === 'Reopened' ? String(reopeningReason).trim() : null,
  });
}

function parseDate(value, fieldName, endOfDay = false) {
  if (!value) return null;
  const raw = String(value).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
    : new Date(raw);
  if (Number.isNaN(date.getTime())) throw new AppError(`${fieldName} is not a valid date.`, 400);
  return date;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getStudentScheduleHistory(studentIdentifier) {
  const identifier = String(studentIdentifier || '').trim();
  let profile = null;
  if (mongoose.isValidObjectId(identifier)) {
    profile = await StudentProfile.findOne({ $or: [{ _id: identifier }, { user: identifier }] })
      .select('_id')
      .lean();
  } else if (STUDENT_ID_PATTERN.test(identifier)) {
    profile = await StudentProfile.findOne({ studentId: identifier }).select('_id').lean();
  } else {
    throw new AppError('Student identifier is invalid.', 400);
  }
  if (!profile) throw new AppError('Student profile not found.', 404);
  const activities = await ScheduleActivityHistory.find({ student: profile._id })
    .sort({ timestamp: 1, scheduleVersion: 1 })
    .lean();
  return { activities, total: activities.length };
}

export async function listScheduleActivityHistory(query = {}) {
  const filter = {};
  const action = String(query.action || '').trim();
  if (action && action !== 'all') {
    if (!ACTIONS.includes(action)) throw new AppError(`action must be one of ${ACTIONS.join(', ')}.`, 400);
    filter.action = action;
  }

  const startDate = parseDate(query.startDate, 'startDate');
  const endDate = parseDate(query.endDate, 'endDate', true);
  if (startDate && endDate && startDate > endDate) {
    throw new AppError('startDate cannot be after endDate.', 400);
  }
  if (startDate || endDate) {
    filter.timestamp = {};
    if (startDate) filter.timestamp.$gte = startDate;
    if (endDate) filter.timestamp.$lte = endDate;
  }

  const search = String(query.search || '').trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { studentId: regex },
      { studentName: regex },
      { staffFullName: regex },
      { staffEmail: regex },
    ];
  }

  const activities = await ScheduleActivityHistory.find(filter)
    .sort({ timestamp: -1, scheduleVersion: -1 })
    .lean();
  return { activities, total: activities.length };
}
