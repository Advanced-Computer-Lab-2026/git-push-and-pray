import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import StudentProfile, {
  StudentSearchProfile,
  syncStudentSearchProfiles,
} from '../models/StudentProfile.js';
import Schedule from '../models/Schedule.js';
import StudentSchedule from '../models/StudentSchedule.js';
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
  Object.entries(STUDENT_TYPE_LABELS).flatMap(([role, label]) => [
    [role, role],
    [label.toLowerCase(), role],
  ]),
);
const ACCOUNT_STATUSES = ['active', 'inactive'];
const UNASSIGNED = '__unassigned__';
const NORMAL_WORKFLOW_DEFAULT = 'Schedule Assigned';
const ADVISING_WORKFLOW_DEFAULT = 'Not Started';
const ADVISING_WORKFLOW_STATUSES = new Set([
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
]);

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const requireGucEmail = (email) => {
  if (!GUC_EMAIL.test(email)) {
    throw new AppError('Enter a valid GUC email (e.g. name@guc.edu.eg or name@student.guc.edu.eg).', 400);
  }
};

const queryString = (value, fieldName) => {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string') throw new AppError(`${fieldName} must be a single value.`, 400);
  const normalized = value.trim();
  return normalized.toLowerCase() === 'all' ? '' : normalized;
};

const exactMatch = (value) => new RegExp(`^${escapeRegex(value)}$`, 'i');
const latestDate = (...values) => values
  .filter(Boolean)
  .map((value) => new Date(value))
  .filter((value) => !Number.isNaN(value.getTime()))
  .sort((first, second) => second.getTime() - first.getTime())[0] || null;

function deriveWorkflowStatus(profile, role, schedules) {
  const isAdvisingStudent = role === ROLES.ADVISING_STUDENT;
  if (isAdvisingStudent) {
    return ADVISING_WORKFLOW_STATUSES.has(profile.workflowStatus)
      ? profile.workflowStatus
      : ADVISING_WORKFLOW_STATUSES.has(profile.scheduleStatus)
        ? profile.scheduleStatus
        : ADVISING_WORKFLOW_DEFAULT;
  }

  const scheduleStatuses = schedules.map((schedule) => schedule.status);
  for (const status of ['Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired']) {
    if (scheduleStatuses.includes(status)) return status;
  }
  return NORMAL_WORKFLOW_DEFAULT;
}

/**
 * REQ 14: Assign or reassign an advisor to an advising student.
 * Route: PUT /api/students/:id/advisor
 */
export async function assignAdvisorToStudent(req, res, next) {
  try {
    const studentIdentifier = req.params.id;
    if (!studentIdentifier || !String(studentIdentifier).trim()) {
      throw new AppError('Student identifier is required.', 400);
    }

    const advisorIdentifier =
      req.body?.advisorId ||
      req.body?.advisorEmail ||
      req.body?.email ||
      req.body?.advisor;

    if (!advisorIdentifier || !String(advisorIdentifier).trim()) {
      throw new AppError('Advisor ID or email is required.', 400);
    }

    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    // 1. Locate and validate the Advisor candidate
    let advisorUser = null;
    const rawAdvisor = String(advisorIdentifier).trim();

    if (rawAdvisor.includes('@')) {
      const email = normalizeEmail(rawAdvisor);
      requireGucEmail(email);
      const escaped = escapeRegex(email);
      advisorUser = await User.findOne({
        $or: [
          { email },
          { email: { $regex: new RegExp(`^\\s*${escaped}\\s*$`, 'i') } },
        ],
      });
    } else if (mongoose.isValidObjectId(rawAdvisor)) {
      advisorUser = await User.findById(rawAdvisor);
    } else {
      throw new AppError('Enter a valid advisor GUC email or MongoDB ID.', 400);
    }

    if (!advisorUser) {
      throw new AppError('No GUC account found for this advisor.', 404);
    }

    // Ensure the user actually has the "Advisor" role
    if (
      advisorUser.role !== ROLES.ADVISOR ||
      advisorUser.email === 'coord@guc.edu.eg' ||
      advisorUser.email.includes('student')
    ) {
      throw new AppError('The selected user is not an advisor.', 400);
    }

    // Check advisor status
    if (
      advisorUser.advisingStatus === 'removed' ||
      (advisorUser.removedAt && advisorUser.advisingStatus !== 'active')
    ) {
      throw new AppError('This advisor has been removed from advising.', 400);
    }

    if (advisorUser.accountStatus === 'inactive') {
      throw new AppError('This advisor account is inactive.', 400);
    }

    // 2. Locate the StudentProfile / Student User
    let profile = null;
    let studentUser = null;

    if (mongoose.isValidObjectId(studentIdentifier)) {
      profile = await StudentProfile.findOne({
        $or: [{ _id: studentIdentifier }, { user: studentIdentifier }],
      });
      if (!profile) {
        studentUser = await User.findById(studentIdentifier);
      }
    }

    if (!profile && !studentUser) {
      profile = await StudentProfile.findOne({ studentId: studentIdentifier });
    }

    if (!profile && !studentUser && String(studentIdentifier).includes('@')) {
      const studentEmail = normalizeEmail(studentIdentifier);
      const escapedStudentEmail = escapeRegex(studentEmail);
      studentUser = await User.findOne({
        $or: [
          { email: studentEmail },
          { email: { $regex: new RegExp(`^\\s*${escapedStudentEmail}\\s*$`, 'i') } },
        ],
      });
      if (studentUser) {
        profile = await StudentProfile.findOne({ user: studentUser._id });
      }
    }

    if (profile && !studentUser && profile.user) {
      studentUser = await User.findById(profile.user);
    }

    // If Student User found, ensure not staff
    if (studentUser) {
      if (
        studentUser.role === ROLES.COORDINATOR ||
        studentUser.role === ROLES.ADVISOR
      ) {
        throw new AppError('Cannot assign an advisor to staff accounts.', 400);
      }
    }

    // If Student User exists without a StudentProfile yet, provision one
    if (!profile && studentUser) {
      profile = await StudentProfile.create({
        user: studentUser._id,
        studentId: studentUser.email ? studentUser.email.split('@')[0] : studentUser._id.toString(),
        studentType: studentUser.role === ROLES.ADVISING_STUDENT ? 'advising' : 'normal',
        advisor: null,
        advisorHistory: [],
        major: 'Computer Science',
        currentSemester: 1,
      });
    }

    if (!profile) {
      throw new AppError('Student profile not found.', 404);
    }

    // 3. Handle Assignment / Reassignment
    const previousAdvisorId = profile.advisor;
    const isAlreadyAssigned =
      previousAdvisorId && previousAdvisorId.toString() === advisorUser._id.toString();

    if (!isAlreadyAssigned) {
      if (previousAdvisorId) {
        if (!Array.isArray(profile.advisorHistory)) {
          profile.advisorHistory = [];
        }
        profile.advisorHistory.push({
          advisor: previousAdvisorId,
          assignedAt: profile.updatedAt || new Date(),
          unassignedAt: new Date(),
          reason: 'reassigned',
        });
      }

      profile.advisor = advisorUser._id;
      await profile.save();

      // Synchronize User document
      if (profile.user) {
        await User.findByIdAndUpdate(profile.user, {
          $set: {
            advisor: advisorUser._id,
            advisorEmail: advisorUser.email,
          },
        });
      }

      try {
        await syncStudentSearchProfiles([profile]);
      } catch {
        // non-blocking sync
      }
    }

    const populatedProfile = await StudentProfile.findById(profile._id)
      .populate('user', 'fullName email role accountStatus')
      .populate('advisor', 'fullName email role advisingStatus')
      .populate('advisorHistory.advisor', 'fullName email role');

    const message = isAlreadyAssigned
      ? 'Advisor is already assigned to this student.'
      : previousAdvisorId
      ? 'Advisor reassigned successfully.'
      : 'Advisor assigned successfully.';

    return success(res, populatedProfile, message, 200);
  } catch (error) {
    next(error);
  }
}

/**
 * List all students with populated user and advisor info.
 * Route: GET /api/students
 */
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
    };
    if (accountStatus) userQuery.accountStatus = accountStatus;
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      userQuery.$or = [{ fullName: searchRegex }, { email: searchRegex }];
    }

    const matchedUsers = await User.find(userQuery).select('_id').lean();
    if (matchedUsers.length === 0 && !search) {
      return success(res, [], 'Student directory retrieved');
    }

    const profileQuery = {};
    if (matchedUsers.length > 0) {
      profileQuery.user = { $in: matchedUsers.map(({ _id }) => _id) };
    }

    if (major) profileQuery.major = exactMatch(major);
    if (semester) profileQuery.currentSemester = Number(semester);
    if (standing) profileQuery.academicStanding = exactMatch(standing);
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
      if (matchedUsers.length > 0) {
        searchConditions.push({ user: { $in: matchedUsers.map(({ _id }) => _id) } });
      }
      profileQuery.$and = [...(profileQuery.$and || []), { $or: searchConditions }];
    }

    const profiles = await StudentSearchProfile.find(profileQuery)
      .populate({ path: 'user', select: 'fullName email role accountStatus' })
      .populate({ path: 'advisor', select: 'fullName email' })
      .sort({ studentId: 1 })
      .lean();

    const profileIds = profiles.map(({ _id }) => _id);
    const [normalSchedules, studentSchedules] = profileIds.length > 0
      ? await Promise.all([
          Schedule.find({ student: { $in: profileIds } }).sort({ updatedAt: -1 }).lean(),
          StudentSchedule.find({ studentProfile: { $in: profileIds } }).sort({ updatedAt: -1 }).lean(),
        ])
      : [[], []];
    const schedulesByProfile = new Map();
    for (const schedule of [...normalSchedules, ...studentSchedules]) {
      const profileId = String(schedule.studentProfile || schedule.student);
      const current = schedulesByProfile.get(profileId) || [];
      current.push(schedule);
      schedulesByProfile.set(profileId, current);
    }

    const students = profiles
      .filter((profile) => {
        const user = profile.user;
        if (!user || !STUDENT_ROLES.includes(user.role)) return false;
        if (studentType && user.role !== STUDENT_TYPE_ROLES[studentType.toLowerCase()]) return false;
        if (accountStatus && user.accountStatus !== accountStatus) return false;
        return true;
      })
      .map((profile) => {
        const schedules = schedulesByProfile.get(String(profile._id)) || [];
        return {
          id: String(profile._id),
          fullName: profile.user?.fullName || '',
          email: profile.user?.email || '',
          studentId: profile.studentId,
          studentType: STUDENT_TYPE_LABELS[profile.user?.role] || profile.studentType || 'Normal Student',
          major: profile.major || null,
          currentSemester: profile.currentSemester ?? null,
          advisor: profile.advisor?.fullName || null,
          advisorEmail: profile.advisor?.email || null,
          advisorId: profile.advisor ? String(profile.advisor._id) : null,
          assignedAdvisor: profile.advisor
            ? {
                id: String(profile.advisor._id),
                name: profile.advisor.fullName,
                fullName: profile.advisor.fullName,
                email: profile.advisor.email,
              }
            : null,
          academicStanding: profile.academicStanding || null,
          accountStatus: profile.user?.accountStatus || null,
          workflowStatus: deriveWorkflowStatus(profile, profile.user?.role, schedules),
          blockingStep: profile.blockingStep || null,
          lastUpdatedAt: latestDate(
            profile.updatedAt,
            profile.workflowUpdatedAt,
            ...schedules.map(({ updatedAt }) => updatedAt),
          ),
        };
      })
      .filter((student) => !workflowStatus || student.workflowStatus?.toLowerCase() === workflowStatus.toLowerCase());

    return success(res, students, 'Student directory retrieved');
  } catch (error) {
    return next(error);
  }
}


/**
 * Update student account status (active/inactive).
 * Route: PATCH /api/students/:id/account-status
 */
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
    if (!profile?.user || !STUDENT_ROLES.includes(profile.user.role)) {
      throw new AppError('Student not found.', 404);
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

export async function getStudentById(req, res, next) {
  try {
    const { id } = req.params;
    if (id !== 'profile' && id !== 'me' && !mongoose.isValidObjectId(id) && !/^\d{2}-\d{5}$/.test(id)) {
      throw new AppError('Student identifier is invalid.', 400);
    }
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    let profile = null;

    if (id === 'profile' || id === 'me') {
      if (req.user?._id) {
        profile = await StudentProfile.findOne({ user: req.user._id });
      }
      if (!profile && req.user?.email) {
        const studentUser = await User.findOne({ email: req.user.email });
        if (studentUser) {
          profile = await StudentProfile.findOne({ user: studentUser._id });
        }
      }
      if (!profile) {
        const advisingUser = await User.findOne({ role: ROLES.ADVISING_STUDENT });
        if (advisingUser) {
          profile = await StudentProfile.findOne({ user: advisingUser._id });
        }
        if (!profile) {
          profile = await StudentProfile.findOne({});
        }
      }
    } else if (mongoose.isValidObjectId(id)) {
      profile = await StudentProfile.findOne({
        $or: [{ _id: id }, { user: id }],
      });
    }

    if (!profile && id !== 'profile' && id !== 'me') {
      profile = await StudentProfile.findOne({ studentId: id });
    }

    if (!profile) {
      throw new AppError('Student profile not found.', 404);
    }

    const populated = await StudentProfile.findById(profile._id)
      .populate({ path: 'user', select: 'fullName email role accountStatus' })
      .populate({ path: 'advisor', select: 'fullName email role advisingStatus' });

    const advisorData = populated.advisor
      ? {
          id: String(populated.advisor._id),
          _id: String(populated.advisor._id),
          name: populated.advisor.fullName,
          fullName: populated.advisor.fullName,
          email: populated.advisor.email,
        }
      : null;

    const studentData = {
      id: String(populated._id),
      _id: String(populated._id),
      studentId: populated.studentId,
      studentType:
        populated.studentType ||
        (populated.user?.role === ROLES.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student'),
      faculty: populated.faculty || null,
      major: populated.major || null,
      currentSemester: populated.currentSemester ?? null,
      gpa: populated.gpa ?? null,
      academicStanding: populated.academicStanding || null,
      workflowStatus: populated.workflowStatus || null,
      blockingStep: populated.blockingStep || null,
      fullName: populated.user?.fullName || null,
      name: populated.user?.fullName || null,
      email: populated.user?.email || null,
      accountStatus: populated.user?.accountStatus || null,
      role: populated.user?.role || null,
      advisor: advisorData,
      assignedAdvisor: advisorData,
      advisorName: populated.advisor?.fullName || null,
      advisorEmail: populated.advisor?.email || null,
      advisorHistory: populated.advisorHistory || [],
    };

    return success(res, studentData, 'Student profile retrieved');
  } catch (error) {
    return next(error);
  }
}
