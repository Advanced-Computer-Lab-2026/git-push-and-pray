import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import SchedulingPreference from '../models/view_advisor_schedule_model.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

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

  // Accept the Mongo profile ID or the university student ID used by staff.
  const studentFilter = mongoose.isObjectIdOrHexString(studentId)
    ? { _id: studentId }
    : { studentId: studentId.trim() };
  const student = await StudentProfile.findOne(studentFilter)
    .populate('user', 'role fullName')
    .select('studentId user');

  if (!student || student.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }

  const record = await SchedulingPreference.findOne({
    student: student._id,
    term: term._id,
  })
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();

  // Return an empty list when no preferences exist so draft creation can continue.
  const preferences = [...(record?.preferences ?? [])].sort(
    (first, second) => first.priority - second.priority
  );

  return success(
    res,
    {
      studentId: student.studentId,
      studentName: student.user?.fullName ?? null,
      termId: term._id,
      preferences,
      lastUpdatedAt: record?.updatedAt ?? null,
    },
    record ? 'Scheduling preferences retrieved successfully.' : 'No scheduling preferences have been submitted.'
  );
}
