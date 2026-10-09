import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';
import { escapeRegex, GUC_EMAIL } from '../utils/validation.js';

const STUDENT_ROLES = [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT];
const STUDENT_TYPE_LABELS = {
  [ROLES.NORMAL_STUDENT]: 'Normal Student',
  [ROLES.ADVISING_STUDENT]: 'Advising Student',
};

export async function listStudents(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const search = String(req.query.search || '').trim().slice(0, 100);
    const studentUsersQuery = { role: { $in: STUDENT_ROLES }, email: GUC_EMAIL };
    let studentIdSearch;

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      studentUsersQuery.$or = [
        { fullName: searchRegex },
        { email: searchRegex },
      ];
      studentIdSearch = { studentId: searchRegex };
    }

    const studentUsers = await User.find(studentUsersQuery).select('_id').lean();
    const profileConditions = [];

    if (studentUsers.length > 0) {
      profileConditions.push({ user: { $in: studentUsers.map(({ _id }) => _id) } });
    }
    if (studentIdSearch) profileConditions.push(studentIdSearch);

    if (profileConditions.length === 0) {
      return success(res, [], 'Student directory retrieved');
    }

    const profiles = await StudentProfile.find(
      profileConditions.length === 1 ? profileConditions[0] : { $or: profileConditions },
    )
      .populate({ path: 'user', select: 'fullName email role' })
      .populate({ path: 'advisor', select: 'fullName email' })
      .sort({ studentId: 1 })
      .lean();

    const students = profiles
      .filter((profile) => profile.user && STUDENT_ROLES.includes(profile.user.role))
      .map((profile) => ({
        id: String(profile._id),
        fullName: profile.user.fullName,
        email: profile.user.email,
        studentId: profile.studentId,
        studentType: STUDENT_TYPE_LABELS[profile.user.role] || profile.studentType || null,
        major: profile.major || null,
        currentSemester: profile.currentSemester ?? null,
        advisor: profile.advisor?.fullName || null,
        workflowStatus: profile.workflowStatus || null,
        blockingStep: profile.blockingStep || null,
        lastUpdatedAt: profile.workflowUpdatedAt || profile.updatedAt || null,
      }));

    return success(res, students, 'Student directory retrieved');
  } catch (error) {
    return next(error);
  }
}
