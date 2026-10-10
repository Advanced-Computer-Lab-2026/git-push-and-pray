import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import StudentProfile, { StudentSearchProfile } from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';
import { escapeRegex, GUC_EMAIL } from '../utils/validation.js';

const STUDENT_ROLES = [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT];
const STUDENT_TYPE_LABELS = {
  [ROLES.NORMAL_STUDENT]: 'Normal Student',
  [ROLES.ADVISING_STUDENT]: 'Advising Student',
};
const STUDENT_TYPE_ROLES = Object.fromEntries(
  Object.entries(STUDENT_TYPE_LABELS).flatMap(([role, label]) => [[role, role], [label.toLowerCase(), role]]),
);
const ACCOUNT_STATUSES = ['active', 'inactive'];
const UNASSIGNED = '__unassigned__';

const queryString = (value, fieldName) => {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string') throw new AppError(`${fieldName} must be a single value.`, 400);
  return value.trim();
};

const exactMatch = (value) => new RegExp(`^${escapeRegex(value)}$`, 'i');

export async function listStudents(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const search = queryString(req.query.search, 'search').slice(0, 100);
    const studentType = queryString(req.query.studentType, 'studentType');
    const advisor = queryString(req.query.assignedAdvisor ?? req.query.advisor, 'assignedAdvisor');
    const major = queryString(req.query.major, 'major');
    const semester = queryString(req.query.currentSemester, 'currentSemester');
    const standing = queryString(req.query.academicStanding, 'academicStanding');
    const workflowStatus = queryString(req.query.workflowStatus, 'workflowStatus');
    const blockingStep = queryString(req.query.blockingStep, 'blockingStep');
    const accountStatus = queryString(req.query.accountStatus, 'accountStatus').toLowerCase();

    if (studentType && !STUDENT_TYPE_ROLES[studentType.toLowerCase()]) {
      throw new AppError('studentType must be Normal Student or Advising Student.', 400);
    }
    if (semester && (!/^\d+$/.test(semester) || Number(semester) < 1)) {
      throw new AppError('currentSemester must be a positive integer.', 400);
    }
    if (accountStatus && !ACCOUNT_STATUSES.includes(accountStatus)) {
      throw new AppError('accountStatus must be active or inactive.', 400);
    }
    if (advisor && advisor !== UNASSIGNED && !mongoose.isValidObjectId(advisor)) {
      throw new AppError('assignedAdvisor must be a valid advisor ID.', 400);
    }

    const userQuery = {
      role: { $in: studentType ? [STUDENT_TYPE_ROLES[studentType.toLowerCase()]] : STUDENT_ROLES },
      email: GUC_EMAIL,
    };
    if (accountStatus) userQuery.accountStatus = accountStatus;
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      userQuery.$or = [{ fullName: searchRegex }, { email: searchRegex }];
    }

    const studentUsers = await User.find(userQuery).select('_id').lean();
    if (studentUsers.length === 0 && !search) {
      return success(res, [], 'Student directory retrieved');
    }

    const profileQuery = {};
    if (studentUsers.length > 0) {
      profileQuery.user = { $in: studentUsers.map(({ _id }) => _id) };
    }

    if (major) profileQuery.major = exactMatch(major);
    if (semester) profileQuery.currentSemester = Number(semester);
    if (standing) profileQuery.academicStanding = exactMatch(standing);
    if (workflowStatus) profileQuery.workflowStatus = exactMatch(workflowStatus);
    if (blockingStep) {
      if (blockingStep.toLowerCase() === 'none') {
        profileQuery.$and = [{
          $or: [{ blockingStep: { $exists: false } }, { blockingStep: null }, { blockingStep: '' }],
        }];
      } else {
        profileQuery.blockingStep = exactMatch(blockingStep);
      }
    }
    if (advisor) {
      if (advisor === UNASSIGNED) {
        profileQuery.advisor = { $in: [null] };
      } else {
        profileQuery.advisor = advisor;
      }
    }

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      const searchConditions = [{ studentId: searchRegex }];
      if (studentUsers.length > 0) {
        searchConditions.push({ user: { $in: studentUsers.map(({ _id }) => _id) } });
      }
      profileQuery.$and = [...(profileQuery.$and || []), { $or: searchConditions }];
    }

    const profiles = await StudentSearchProfile.find(profileQuery)
      .populate({ path: 'user', select: 'fullName email role accountStatus' })
      .populate({ path: 'advisor', select: 'fullName email' })
      .sort({ studentId: 1 })
      .lean();

    const students = profiles
      .filter((profile) => {
        const user = profile.user;
        if (!user || !STUDENT_ROLES.includes(user.role) || !GUC_EMAIL.test(user.email || '')) return false;
        if (studentType && user.role !== STUDENT_TYPE_ROLES[studentType.toLowerCase()]) return false;
        if (accountStatus && user.accountStatus !== accountStatus) return false;
        return true;
      })
      .map((profile) => ({
        id: String(profile._id),
        fullName: profile.user.fullName,
        email: profile.user.email,
        studentId: profile.studentId,
        studentType: STUDENT_TYPE_LABELS[profile.user.role],
        major: profile.major || null,
        currentSemester: profile.currentSemester ?? null,
        advisor: profile.advisor?.fullName || null,
        advisorId: profile.advisor ? String(profile.advisor._id) : null,
        academicStanding: profile.academicStanding || null,
        accountStatus: profile.user.accountStatus || null,
        workflowStatus: profile.workflowStatus || null,
        blockingStep: profile.blockingStep || null,
        lastUpdatedAt: profile.workflowUpdatedAt || profile.updatedAt || null,
      }));

    return success(res, students, 'Student directory retrieved');
  } catch (error) {
    return next(error);
  }
}

export async function updateStudentAccountStatus(req, res, next) {
  try {
    const { accountStatus } = req.body || {};
    if (!ACCOUNT_STATUSES.includes(accountStatus)) {
      throw new AppError('accountStatus must be active or inactive.', 400);
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError('Student ID is invalid.', 400);
    }
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const profile = await StudentProfile.findById(req.params.id).populate({
      path: 'user',
      select: 'fullName email role accountStatus',
    });
    if (!profile?.user || !STUDENT_ROLES.includes(profile.user.role) || !GUC_EMAIL.test(profile.user.email || '')) {
      throw new AppError('GUC student not found.', 404);
    }

    profile.user.accountStatus = accountStatus;
    await profile.user.save();

    return success(
      res,
      { id: String(profile._id), accountStatus: profile.user.accountStatus },
      `Student account ${accountStatus}`,
    );
  } catch (error) {
    return next(error);
  }
}
