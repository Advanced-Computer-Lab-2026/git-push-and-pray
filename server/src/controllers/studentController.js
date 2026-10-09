import mongoose from 'mongoose';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

const GUC_EMAIL = /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*guc\.edu\.eg$/i;

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const escapeRegex = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const requireGucEmail = (email) => {
  if (!GUC_EMAIL.test(email)) {
    throw new AppError('Enter a valid GUC email (e.g. name@guc.edu.eg or name@student.guc.edu.eg).', 400);
  }
};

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

    // Requirement: Ensure the logic validates that the assigned user actually has the "Advisor" role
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
      // If student previously had a different advisor, record it in advisorHistory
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
    }

    const populatedProfile = await StudentProfile.findById(profile._id)
      .populate('user', 'fullName email role')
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

    // Make sure students in users collection are represented in StudentProfile
    const studentUsers = await User.find({
      role: { $in: [ROLES.ADVISING_STUDENT, ROLES.NORMAL_STUDENT] },
    }).select('_id fullName email role advisor advisorEmail');

    const existingProfiles = await StudentProfile.find();
    const existingUserIds = new Set(existingProfiles.map((p) => p.user?.toString()));

    for (const u of studentUsers) {
      if (!existingUserIds.has(u._id.toString())) {
        try {
          await StudentProfile.create({
            user: u._id,
            studentId: u.email ? u.email.split('@')[0] : u._id.toString(),
            studentType: u.role === ROLES.ADVISING_STUDENT ? 'advising' : 'normal',
            advisor: u.advisor || null,
            advisorHistory: [],
          });
        } catch {
          // ignore concurrent creation conflicts
        }
      }
    }

    const profiles = await StudentProfile.find()
      .populate('user', 'fullName email role')
      .populate('advisor', 'fullName email role advisingStatus')
      .populate('advisorHistory.advisor', 'fullName email role')
      .sort({ updatedAt: -1 });

    let result = profiles;

    if (req.query.role) {
      result = result.filter((p) => p.user?.role === req.query.role);
    }

    if (req.query.assigned === 'true') {
      result = result.filter((p) => Boolean(p.advisor));
    } else if (req.query.assigned === 'false') {
      result = result.filter((p) => !p.advisor);
    }

    if (req.query.search) {
      const term = req.query.search.toLowerCase();
      result = result.filter(
        (p) =>
          p.studentId?.toLowerCase().includes(term) ||
          p.user?.fullName?.toLowerCase().includes(term) ||
          p.user?.email?.toLowerCase().includes(term) ||
          p.major?.toLowerCase().includes(term)
      );
    }

    return success(res, result, 'Students retrieved successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Get student by ID.
 * Route: GET /api/students/:id
 */
export async function getStudentById(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const { id } = req.params;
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

    const populated = await StudentProfile.findById(profile._id)
      .populate('user', 'fullName email role')
      .populate('advisor', 'fullName email role advisingStatus')
      .populate('advisorHistory.advisor', 'fullName email role');

    return success(res, populated, 'Student retrieved successfully.');
  } catch (error) {
    next(error);
  }
}
