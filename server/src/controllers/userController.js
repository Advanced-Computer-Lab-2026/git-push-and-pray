import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { canHaveAdvisor } from '../utils/studentAdvisor.js';

/**
 * Requirement 4: View Profile Information - Self Profile Endpoint
 * 
 * Acceptance Criteria:
 * - Common Attributes: Full Name, GUC Email, Role.
 * - Student-Specific Attributes: Student ID, Student Type, Major, Current Semester,
 *   Academic Standing, Assigned Advisor, Schedule Status.
 * - Strict Access Control & Privacy: Relies solely on req.user._id extracted from the verified session.
 */
export async function getMyProfile(req, res, next) {
  try {
    const user = req.user;

    const isStudent = user.role === ROLES.NORMAL_STUDENT || user.role === ROLES.ADVISING_STUDENT;

    // Common Profile Attributes for all GUC users
    const commonData = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
    };

    if (!isStudent) {
      // Staff / Administrator Profile (cleanly excludes student-specific academic fields)
      return res.status(200).json({
        success: true,
        data: {
          ...commonData,
          isStudent: false,
        },
      });
    }

    // Student-Specific Attributes
    const studentProfile = await StudentProfile.findOne({ user: user._id }).populate(
      'advisor',
      'fullName email'
    );

    return res.status(200).json({
      success: true,
      data: {
        ...commonData,
        isStudent: true,
        studentId: studentProfile?.studentId || null,
        studentType: studentProfile?.studentType || (user.role === ROLES.ADVISING_STUDENT ? 'Advising' : 'Normal'),
        major: studentProfile?.major || null,
        currentSemester: studentProfile?.currentSemester ?? null,
        academicStanding: studentProfile?.academicStanding || null,
        assignedAdvisor: assignedAdvisor(studentProfile, user.role),
        scheduleStatus: studentProfile?.workflowStatus || studentProfile?.scheduleStatus || null,
      },
    });
  } catch (error) {
    return next(error);
  }
}

// Only advising students have an assigned advisor (Reqs 4, 14, 15); a normal student's
// profile never shows one, even if a stale reference is still stored.
function assignedAdvisor(studentProfile, role) {
  if (!canHaveAdvisor(role) || !studentProfile?.advisor) return null;
  return {
    id: studentProfile.advisor._id,
    fullName: studentProfile.advisor.fullName,
    email: studentProfile.advisor.email,
  };
}

/**
 * Parameterized Profile Endpoint with Strict Self-Access Control
 * 
 * Educational note:
 * Enforces Requirement 4 Acceptance Criteria: "Users are strictly restricted to viewing only their own profile information."
 * If any non-admin attempts to query another user's ID, the request is rejected with 403 Forbidden.
 */
export async function getUserProfileById(req, res, next) {
  try {
    const requestedId = req.params.id;
    const currentUserId = req.user._id.toString();

    // Strict privacy verification: every role may only inspect its own profile (Req 4)
    if (requestedId !== currentUserId) {
      return res.status(403).json({
        success: false,
        message: 'Access restricted: You are strictly restricted to viewing only your own profile information.',
      });
    }

    const targetUser = await User.findById(requestedId);
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User profile not found.',
      });
    }

    const isStudent = targetUser.role === ROLES.NORMAL_STUDENT || targetUser.role === ROLES.ADVISING_STUDENT;
    const commonData = {
      id: targetUser._id,
      fullName: targetUser.fullName,
      email: targetUser.email,
      role: targetUser.role,
      accountStatus: targetUser.accountStatus,
      createdAt: targetUser.createdAt,
    };

    if (!isStudent) {
      return res.status(200).json({
        success: true,
        data: { ...commonData, isStudent: false },
      });
    }

    const studentProfile = await StudentProfile.findOne({ user: targetUser._id }).populate(
      'advisor',
      'fullName email'
    );

    return res.status(200).json({
      success: true,
      data: {
        ...commonData,
        isStudent: true,
        studentId: studentProfile?.studentId || null,
        studentType: studentProfile?.studentType || (targetUser.role === ROLES.ADVISING_STUDENT ? 'Advising' : 'Normal'),
        major: studentProfile?.major || null,
        currentSemester: studentProfile?.currentSemester ?? null,
        academicStanding: studentProfile?.academicStanding || null,
        assignedAdvisor: assignedAdvisor(studentProfile, targetUser.role),
        scheduleStatus: studentProfile?.workflowStatus || studentProfile?.scheduleStatus || null,
      },
    });
  } catch (error) {
    return next(error);
  }
}

