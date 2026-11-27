import mongoose from 'mongoose';
import User from '../models/User.js';
import StudentProfile, { closeAdvisorHistory, syncStudentSearchProfiles } from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';
import { escapeRegex, GUC_EMAIL } from '../utils/validation.js';
import { sendMail } from '../services/mailService.js';

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const requireGucEmail = (email) => {
  if (!GUC_EMAIL.test(email)) {
    throw new AppError('Enter a valid GUC email (e.g. name@guc.edu.eg or name@student.guc.edu.eg).', 400);
  }
};

const findAdvisorByGucEmail = async (rawEmail) => {
  if (!rawEmail || !String(rawEmail).trim()) {
    throw new AppError('Email is required.', 400);
  }
  const email = normalizeEmail(rawEmail);
  requireGucEmail(email);
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const escaped = escapeRegex(email);
  const user = await User.findOne({
    $or: [
      { email },
      { email: { $regex: new RegExp(`^\\s*${escaped}\\s*$`, 'i') } },
    ],
  }).select('fullName email role advisingStatus accountStatus removedAt removedBy');

  if (!user) {
    throw new AppError('No GUC account found for this email.', 404);
  }

  // Only advisor accounts can join the advising system. Coordinators and Administrators keep
  // their own role (an account has exactly one role), and students can never be advisors.
  if (user.role !== ROLES.ADVISOR) {
    const roleLabel = String(user.role || 'unknown').replace('-', ' ');
    throw new AppError(`This account belongs to a ${roleLabel}, not an advisor.`, 400);
  }

  return user;
};

// Accounts saved before advisingStatus existed have no value and count as active.
const getAdvisingStatus = (user) => user.advisingStatus || 'active';

// Req 11: what "Add advisor" does for the selected account
const ADD_ACTIONS = { pending: 'add', removed: 'reactivate', active: null };

// REQ 11: Name preview lookup
// Returns only the full name, email and current advising status
export async function lookupAdvisor(req, res, next) {
  try {
    const user = await findAdvisorByGucEmail(req.query?.email);
    const advisingStatus = getAdvisingStatus(user);

    return success(
      res,
      {
        fullName: user.fullName,
        email: user.email,
        advisingStatus,
        action: ADD_ACTIONS[advisingStatus] ?? null,
      },
      'Advisor candidate found'
    );
  } catch (error) {
    next(error);
  }
}

// REQ 11: Add / Activate Advisor
export async function addAdvisor(req, res, next) {
  try {
    const user = await findAdvisorByGucEmail(req.body?.email);
    const currentStatus = getAdvisingStatus(user);

    if (currentStatus === 'active') {
      throw new AppError('This advisor is already active.', 409);
    }
    const action = ADD_ACTIONS[currentStatus];

    // New advisors join the advising system; removed advisors are re-activated.
    user.advisingStatus = 'active';
    user.removedAt = null;
    user.removedBy = null;
    await user.save();

    // Req 13: send added email
    let mailWarning = false;
    try {
      const coordinatorId = req.user?._id || req.user?.id || new mongoose.Types.ObjectId('64f000000000000000000001');
      const coordinatorName = req.user?.fullName || req.user?.name || 'Dept Coordinator';
      const coordinatorEmail = req.user?.email || 'seed.coordinator@guc.edu.eg';
      const actionTime =
        new Date().toLocaleString('en-US', {
          dateStyle: 'full',
          timeStyle: 'medium',
          timeZone: 'UTC',
        }) + ' UTC';

      await sendMail({
        recipient: {
          user: user._id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
        },
        sender: 'GUC Advising System',
        senderUser: {
          user: coordinatorId,
          fullName: coordinatorName,
          email: coordinatorEmail,
          role: ROLES.COORDINATOR,
        },
        subject: 'You have been added to the advising system',
        body: `Dear ${user.fullName},\n\nYou have been ${action === 'reactivate' ? 're-added' : 'added'} to the advising system as an active advisor.\n\nAction Date/Time: ${actionTime}\nCoordinator: ${coordinatorName}\n\nYou can now log in, access assigned student profiles, and manage academic advising schedules.\n\nBest regards,\nGUC Advising System`,
        type: 'advisor_added',
        triggeredBy: {
          user: coordinatorId,
          fullName: coordinatorName,
        },
      });
    } catch (mailError) {
      console.error('[Req 13] Failed to send advisor added email:', mailError);
      mailWarning = true;
    }

    return success(
      res,
      {
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        advisingStatus: 'active',
        action,
        mailWarning,
      },
      action === 'reactivate' ? 'Advisor re-activated successfully' : 'Advisor added successfully',
      200
    );
  } catch (error) {
    next(error);
  }
}

// REQ 12: Remove Advisor (soft-removal)
export async function removeAdvisor(req, res, next) {
  try {
    const rawEmail =
      req.body?.email ||
      req.query?.email ||
      (req.params?.id && String(req.params.id).includes('@') ? req.params.id : undefined);

    const user = await findAdvisorByGucEmail(rawEmail);
    const currentStatus = getAdvisingStatus(user);

    if (currentStatus === 'removed') {
      throw new AppError('This advisor has already been removed.', 400);
    }
    if (currentStatus === 'pending') {
      throw new AppError('This advisor has not been added to the advising system.', 400);
    }

    // Soft-remove: set advisingStatus to removed plus removedAt and removedBy.
    // Never delete the advisor from users collection. Never touch schedule activity history.
    user.advisingStatus = 'removed';
    user.removedAt = new Date();
    user.removedBy = req.user?._id || req.user?.email || 'coordinator';
    await user.save();

    // Students currently assigned to this advisor:
    // Decision: Do not block removal, and do not delete student schedules or requests.
    // Clear their current advisor (set to null) while preserving an advisor-history record
    // on StudentProfile so Requirement 14 can audit past advising relationships.
    const assignedProfiles = await StudentProfile.find({ advisor: user._id });
    for (const profile of assignedProfiles) {
      closeAdvisorHistory(profile, user._id, user.removedAt, 'advisor_removed');
      profile.advisor = null;
      await profile.save();
    }
    const updatedProfiles = await StudentProfile.find({
      _id: { $in: assignedProfiles.map(({ _id }) => _id) },
    }).lean();
    await syncStudentSearchProfiles(updatedProfiles);

    // Req 13: send removed email
    let mailWarning = false;
    try {
      const coordinatorId = req.user?._id || req.user?.id || new mongoose.Types.ObjectId('64f000000000000000000001');
      const coordinatorName = req.user?.fullName || req.user?.name || 'Dept Coordinator';
      const coordinatorEmail = req.user?.email || 'seed.coordinator@guc.edu.eg';
      const actionTime =
        new Date().toLocaleString('en-US', {
          dateStyle: 'full',
          timeStyle: 'medium',
          timeZone: 'UTC',
        }) + ' UTC';

      await sendMail({
        recipient: {
          user: user._id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
        },
        sender: 'GUC Advising System',
        senderUser: {
          user: coordinatorId,
          fullName: coordinatorName,
          email: coordinatorEmail,
          role: ROLES.COORDINATOR,
        },
        subject: 'You have been removed from the advising system',
        body: `Dear ${user.fullName},\n\nYou have been removed from the advising system.\n\nAction Date/Time: ${actionTime}\nCoordinator: ${coordinatorName}\n\nPlease note that your GUC account remains active and you can still log in to view your mails, but your active advising role has ended.\n\nBest regards,\nGUC Advising System`,
        type: 'advisor_removed',
        triggeredBy: {
          user: coordinatorId,
          fullName: coordinatorName,
        },
      });
    } catch (mailError) {
      console.error('[Req 13] Failed to send advisor removed email:', mailError);
      mailWarning = true;
    }

    return success(
      res,
      {
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        advisingStatus: 'removed',
        removedAt: user.removedAt,
        removedBy: user.removedBy,
        mailWarning,
      },
      'Advisor removed successfully'
    );
  } catch (error) {
    next(error);
  }
}

// Active Advisors List
export async function listAdvisors(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    // Active advisors only, unless the caller also asks for removed / not-yet-added advisors
    const filter = { role: ROLES.ADVISOR };
    if (req.query.includeRemoved !== 'true') {
      filter.advisingStatus = { $nin: ['removed', 'pending'] };
    }

    const advisors = await User.find(filter)
      .select('fullName email role accountStatus advisingStatus removedAt removedBy')
      .sort({ fullName: 1 });

    return success(res, advisors, 'Advisors retrieved successfully');
  } catch (error) {
    next(error);
  }
}
