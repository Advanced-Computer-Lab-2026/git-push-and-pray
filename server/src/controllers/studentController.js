import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import StudentProfile, {
  StudentSearchProfile,
  closeAdvisorHistory,
  syncStudentSearchProfiles,
} from '../models/StudentProfile.js';
import Schedule from '../models/Schedule.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';
import { escapeRegex, GUC_EMAIL } from '../utils/validation.js';
import { canHaveAdvisor } from '../utils/studentAdvisor.js';
import { refreshWorkflowStatus } from '../services/workflowStatusService.js';
import { notifyAdvisorStudentAssigned } from '../services/notificationEventService.js';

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
  .reduce((latest, value) => !latest || value > latest ? value : latest, null);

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
    if (advisorUser.role !== ROLES.ADVISOR) {
      throw new AppError('The selected user is not an advisor.', 400);
    }

    // Only advisors that are active members of the advising system can be assigned (Reqs 11, 12)
    if (advisorUser.advisingStatus && advisorUser.advisingStatus !== 'active') {
      throw new AppError(
        advisorUser.advisingStatus === 'removed'
          ? 'This advisor has been removed from advising.'
          : 'This advisor has not been added to the advising system yet.',
        400,
      );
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

    // Req 14: advisors are assigned to advising students only. Normal students and
    // non-student accounts are rejected even when the caller bypasses the UI.
    if (studentUser && studentUser.role !== ROLES.ADVISING_STUDENT) {
      throw new AppError('Advisors can only be assigned to advising students.', 400);
    }

    if (!profile || !studentUser) {
      throw new AppError('Advising student not found.', 404);
    }

    // 3. Handle Assignment / Reassignment
    const previousAdvisorId = profile.advisor;
    const isAlreadyAssigned =
      previousAdvisorId && previousAdvisorId.toString() === advisorUser._id.toString();

    if (!isAlreadyAssigned) {
      // Reassignment only changes the advisor; schedules, requests and plans stay untouched.
      // The history keeps one entry per assignment period.
      const now = new Date();
      if (previousAdvisorId) closeAdvisorHistory(profile, previousAdvisorId, now, 'reassigned');
      profile.advisorHistory.push({ advisor: advisorUser._id, assignedAt: now, removedAt: null });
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

    let notificationWarning = null;
    if (!isAlreadyAssigned) {
      try {
        await notifyAdvisorStudentAssigned({
          advisorId: advisorUser._id,
          studentProfileId: profile._id,
          studentId: profile.studentId,
          studentName: studentUser.fullName,
          userId: studentUser._id,
        });
      } catch (notificationError) {
        console.error('[Req 119] Failed to notify assigned advisor:', notificationError);
        notificationWarning = 'Assignment succeeded, but the advisor notification could not be sent.';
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

    return success(
      res,
      {
        ...(typeof populatedProfile.toObject === 'function' ? populatedProfile.toObject() : populatedProfile),
        notificationWarning,
      },
      notificationWarning ? `${message} ${notificationWarning}` : message,
      200,
    );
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
    const searchRegex = search ? new RegExp(escapeRegex(search), 'i') : null;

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
    // The advisor filter (including "Unassigned") only applies to advising students:
    // normal students have no advisor, so they are never "unassigned" either.
    if (advisor) userQuery.role.$in = userQuery.role.$in.filter(canHaveAdvisor);
    if (accountStatus) userQuery.accountStatus = accountStatus;

    // Users allowed by the type/account filters; the text search is applied separately
    // so a student-ID match is not lost when the text also matches someone's name or email.
    const matchedUsersQuery = User.find(userQuery).select('_id').lean();
    const textMatchesQuery = search
      ? User.find({
          ...userQuery,
          $or: [{ fullName: searchRegex }, { email: searchRegex }],
        }).select('_id').lean()
      : Promise.resolve([]);
    const [matchedUsers, textMatches] = await Promise.all([matchedUsersQuery, textMatchesQuery]);
    if (matchedUsers.length === 0) {
      return success(res, [], 'Student directory retrieved');
    }

    const profileQuery = { user: { $in: matchedUsers.map(({ _id }) => _id) } };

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
      const searchConditions = [{ studentId: searchRegex }];
      if (textMatches.length > 0) {
        searchConditions.push({ user: { $in: textMatches.map(({ _id }) => _id) } });
      }
      profileQuery.$and = [...(profileQuery.$and || []), { $or: searchConditions }];
    }

    const expiringProfileIds = await StudentProfile.distinct('_id', {
      ...profileQuery,
      workflowStatus: 'Swap Request Open',
    });
    if (expiringProfileIds.length > 0) {
      await refreshWorkflowStatus(expiringProfileIds);
    }
    if (workflowStatus) profileQuery.workflowStatus = exactMatch(workflowStatus);

    const profiles = await StudentSearchProfile.find(profileQuery)
      .populate({ path: 'user', select: 'fullName email role accountStatus' })
      .populate({ path: 'advisor', select: 'fullName email' })
      .sort({ studentId: 1 })
      .lean();

    const profileIds = profiles.map(({ _id }) => _id);
    const [normalSchedules, studentSchedules] = profileIds.length > 0
      ? await Promise.all([
          Schedule.find({ student: { $in: profileIds } }).select('student updatedAt').lean(),
          StudentSchedule.find({ studentProfile: { $in: profileIds } }).select('studentProfile updatedAt').lean(),
        ])
      : [[], []];
    const schedulesByProfile = new Map();
    for (const schedule of [...normalSchedules, ...studentSchedules]) {
      const profileId = String(schedule.studentProfile || schedule.student);
      const current = schedulesByProfile.get(profileId);
      if (!current || new Date(schedule.updatedAt) > new Date(current)) {
        schedulesByProfile.set(profileId, schedule.updatedAt);
      }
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
        // Normal students have no advisor: their advisor fields are always empty.
        const advisorUser = canHaveAdvisor(profile.user?.role) ? profile.advisor : null;
        return {
          id: String(profile._id),
          userId: profile.user?._id ? String(profile.user._id) : null,
          fullName: profile.user?.fullName || '',
          email: profile.user?.email || '',
          studentId: profile.studentId,
          studentType: STUDENT_TYPE_LABELS[profile.user?.role] || profile.studentType || 'Normal Student',
          major: profile.major || null,
          currentSemester: profile.currentSemester ?? null,
          advisor: advisorUser?.fullName || null,
          advisorEmail: advisorUser?.email || null,
          advisorId: advisorUser ? String(advisorUser._id) : null,
          assignedAdvisor: advisorUser
            ? {
                id: String(advisorUser._id),
                name: advisorUser.fullName,
                fullName: advisorUser.fullName,
                email: advisorUser.email,
              }
            : null,
          academicStanding: profile.academicStanding || null,
          accountStatus: profile.user?.accountStatus || null,
          workflowStatus: profile.workflowStatus || null,
          blockingStep: profile.blockingStep || null,
          lastUpdatedAt: latestDate(profile.updatedAt, profile.workflowUpdatedAt, schedulesByProfile.get(String(profile._id))),
        };
      });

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

    if (mongoose.isValidObjectId(id)) {
      profile = await StudentProfile.findOne({
        $or: [{ _id: id }, { user: id }],
      });
    }

    if (!profile) {
      profile = await StudentProfile.findOne({ studentId: id });
    }

    if (!profile) {
      throw new AppError('Student profile not found.', 404);
    }

    return success(res, await presentStudentProfile(profile._id), 'Student profile retrieved');
  } catch (error) {
    return next(error);
  }
}

/**
 * Req 4 / Req 15: the logged-in student's own profile, including the assigned advisor.
 * Route: GET /api/students/profile
 */
export async function getMyStudentProfile(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const userId = req.user?._id || req.user?.id;
    const profile = userId && mongoose.isValidObjectId(String(userId))
      ? await StudentProfile.findOne({ user: userId })
      : null;
    if (!profile) {
      throw new AppError('No student profile was found for this account.', 404);
    }

    return success(res, await presentStudentProfile(profile._id), 'Student profile retrieved');
  } catch (error) {
    return next(error);
  }
}

async function presentStudentProfile(profileId) {
  const populated = await StudentProfile.findById(profileId)
    .populate({ path: 'user', select: 'fullName email role accountStatus' })
    .populate({ path: 'advisor', select: 'fullName email role advisingStatus' });

  // Normal students have no advisor and no advisor history (Reqs 4, 14, 15).
  const advising = canHaveAdvisor(populated.user?.role);
  const advisorUser = advising ? populated.advisor : null;
  const advisorData = advisorUser
    ? {
        id: String(advisorUser._id),
        _id: String(advisorUser._id),
        name: advisorUser.fullName,
        fullName: advisorUser.fullName,
        email: advisorUser.email,
      }
    : null;

  return {
    id: String(populated._id),
    _id: String(populated._id),
    userId: populated.user?._id ? String(populated.user._id) : null,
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
    advisorName: advisorUser?.fullName || null,
    advisorEmail: advisorUser?.email || null,
    advisorHistory: advising ? populated.advisorHistory || [] : [],
    lastUpdatedAt: populated.workflowUpdatedAt || populated.updatedAt || null,
  };
}

/**
 * Req 15: the logged-in advising student's own assigned advisor (full name and GUC email only).
 * Route: GET /api/students/me/advisor
 * A removed advisor (Req 12) is no longer the student's advisor, so the student sees none.
 */
export async function getMyAdvisor(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const userId = req.user?._id || req.user?.id;
    const profile = userId && mongoose.isValidObjectId(String(userId))
      ? await StudentProfile.findOne({ user: userId }).populate('advisor', 'fullName email role advisingStatus')
      : null;
    if (!profile) {
      throw new AppError('No student profile was found for this account.', 404);
    }

    const assigned = profile.advisor;
    const isCurrentAdvisor =
      assigned && assigned.role === ROLES.ADVISOR && (assigned.advisingStatus || 'active') === 'active';
    const advisor = isCurrentAdvisor ? { fullName: assigned.fullName, email: assigned.email } : null;

    return success(
      res,
      { advisor },
      advisor ? 'Assigned advisor retrieved' : 'No advisor has been assigned to you yet.',
    );
  } catch (error) {
    return next(error);
  }
}
