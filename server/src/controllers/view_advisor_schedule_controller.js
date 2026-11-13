import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import SchedulingPreference from '../models/view_advisor_schedule_model.js';
import StudentSchedulingPreference from '../models/StudentSchedulingPreference.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

function toAdvisorPreferences(record) {
  const priorities = new Map();
  const getPriority = (priority) => {
    const rank = Number(priority) || 1;
    if (!priorities.has(rank)) {
      priorities.set(rank, {
        priority: rank,
        preferredDays: [],
        avoidedDays: [],
        preferredTimeRanges: [],
        avoidedTimeRanges: [],
        preferredGroups: [],
        desiredDaysOff: [],
      });
    }
    return priorities.get(rank);
  };

  for (const slot of record.preferredSlots || []) {
    const preference = getPriority(slot.priority);
    const range = { start: slot.startTime, end: slot.endTime };
    if (slot.isAvailable === false) {
      preference.avoidedDays.push(slot.dayOfWeek);
      preference.avoidedTimeRanges.push(range);
    } else {
      preference.preferredDays.push(slot.dayOfWeek);
      preference.preferredTimeRanges.push(range);
    }
  }
  for (const group of record.preferredGroups || []) {
    getPriority(group.priority).preferredGroups.push(group.label);
  }
  for (const dayOff of record.desiredDaysOff || []) {
    getPriority(dayOff.priority).desiredDaysOff.push(dayOff.label);
  }
  if (record.notes) {
    getPriority(record.notesPriority).note = record.notes;
  }

  return [...priorities.values()].sort((first, second) => first.priority - second.priority);
}

export async function loadStudentPreferences(student, termId) {
  const record = await SchedulingPreference.findOne({ student: student._id, term: termId })
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();
  const legacy = record ? null : await StudentSchedulingPreference.findOne({ student: student.user._id })
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();
  return {
    preferences: record
      ? [...(record.preferences ?? [])].sort((first, second) => first.priority - second.priority)
      : legacy ? toAdvisorPreferences(legacy) : [],
    lastUpdatedAt: record?.updatedAt ?? legacy?.updatedAt ?? null,
  };
}

// Req 58: return the latest saved preferences for an advising student and term.
export async function getStudentPreferences(req, res) {
  const { studentId } = req.params;
  const { termId } = req.query;

  if (typeof studentId !== 'string' || !studentId.trim()) {
    throw new AppError('A student ID is required.', 400);
  }

  if (typeof termId !== 'string' || !mongoose.isObjectIdOrHexString(termId)) {
    throw new AppError('A valid termId query parameter is required.', 400);
  }

  const term = await AcademicTerm.findById(termId).select('_id');
  if (!term) {
    throw new AppError('Academic term not found.', 404);
  }

  // Accept the university student ID, StudentProfile ID, or linked User ID.
  const studentIdentifier = studentId.trim();
  const studentFilters = [{ studentId: studentIdentifier }];
  if (mongoose.isObjectIdOrHexString(studentIdentifier)) {
    studentFilters.push({ _id: studentIdentifier }, { user: studentIdentifier });
  }
  const studentFilter = studentFilters.length === 1 ? studentFilters[0] : { $or: studentFilters };
  const student = await StudentProfile.findOne(studentFilter)
    .populate('user', 'role fullName')
    .select('studentId user');

  if (!student || student.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }

  const { preferences, lastUpdatedAt } = await loadStudentPreferences(student, term._id);

  return success(
    res,
    {
      studentId: student.studentId,
      studentName: student.user?.fullName ?? null,
      termId: term._id,
      preferences,
      lastUpdatedAt,
    },
    lastUpdatedAt
      ? 'Scheduling preferences retrieved successfully.'
      : 'No scheduling preferences have been submitted.'
  );
}
