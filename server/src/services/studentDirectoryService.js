import mongoose from 'mongoose';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { calculateBlockingStep, calculateWorkflowStatus } from '../utils/workflowStatus.js';

const fallbackUsers = [
  {
    id: 'admin-1',
    _id: 'admin-1',
    fullName: 'Admin User',
    email: 'admin@guc.edu.eg',
    role: ROLES.ADMINISTRATOR,
    password: 'password123',
    accountStatus: 'active',
  },
  {
    id: 'coordinator-1',
    _id: 'coordinator-1',
    fullName: 'Coordinator User',
    email: 'coordinator@guc.edu.eg',
    role: ROLES.COORDINATOR,
    password: 'password123',
    accountStatus: 'active',
  },
  {
    id: 'advisor-1',
    _id: 'advisor-1',
    fullName: 'Advising Mentor',
    email: 'advisor@guc.edu.eg',
    role: ROLES.ADVISOR,
    password: 'password123',
    accountStatus: 'active',
  },
  {
    id: 'normal-student-1',
    _id: 'normal-student-1',
    fullName: 'Normal Student',
    email: 'normal.student@guc.edu.eg',
    role: ROLES.NORMAL_STUDENT,
    password: 'password123',
    accountStatus: 'active',
  },
  {
    id: 'advising-student-1',
    _id: 'advising-student-1',
    fullName: 'Advising Student',
    email: 'advising.student@guc.edu.eg',
    role: ROLES.ADVISING_STUDENT,
    password: 'password123',
    accountStatus: 'active',
  },
];

const fallbackProfiles = [
  {
    _id: 'student-profile-1',
    id: 'student-profile-1',
    user: 'normal-student-1',
    studentId: '2023001',
    studentType: ROLES.NORMAL_STUDENT,
    major: 'CS',
    currentSemester: 7,
    academicStanding: 'Good',
    advisor: 'advisor-1',
    workflowState: 'Swap Request Open',
    blockingStep: 'Swap Request',
    lastWorkflowUpdate: '2026-10-01T12:30:00.000Z',
    updatedAt: '2026-10-01T12:30:00.000Z',
  },
  {
    _id: 'student-profile-2',
    id: 'student-profile-2',
    user: 'advising-student-1',
    studentId: '2023002',
    studentType: ROLES.ADVISING_STUDENT,
    major: 'CS',
    currentSemester: 6,
    academicStanding: 'Probation',
    advisor: 'advisor-1',
    workflowState: 'Pending Approval',
    blockingStep: 'Approval',
    lastWorkflowUpdate: '2026-09-20T10:00:00.000Z',
    updatedAt: '2026-09-20T10:00:00.000Z',
  },
];

export function createFallbackUserMap() {
  return new Map(fallbackUsers.map((user) => [String(user._id || user.id), user]));
}

export function getFallbackUsers() {
  return fallbackUsers;
}

export function getFallbackProfiles() {
  return fallbackProfiles;
}

export async function findUserByEmail(email) {
  if (mongoose.connection.readyState !== 1) {
    return getFallbackUsers().find((user) => user.email.toLowerCase() === String(email).trim().toLowerCase()) || null;
  }

  return User.findOne({ email: String(email).trim().toLowerCase() }).lean();
}

export async function findUserByIdentifier(identifier) {
  const candidate = String(identifier).trim();
  if (!candidate) {
    return null;
  }

  if (mongoose.connection.readyState !== 1) {
    const user = getFallbackUsers().find((entry) => String(entry._id || entry.id) === candidate || entry.email.toLowerCase() === candidate.toLowerCase());
    return user || null;
  }

  const user = await User.findOne({
    $or: [{ _id: candidate }, { email: candidate.toLowerCase() }],
  }).lean();

  return user;
}

export function serializeStudentEntry(student) {
  const userInfo = student.user || {};
  const advisorInfo = student.advisor || {};
  const profile = student;
  const workflowStatus = calculateWorkflowStatus(profile);

  return {
    _id: profile._id || profile.id,
    userId: userInfo._id || userInfo.id || profile.user || null,
    fullName: userInfo.fullName || 'Unknown Student',
    email: userInfo.email || profile.email || '',
    studentId: profile.studentId || '',
    studentType: profile.studentType || studentTypeLabel(userInfo.role),
    major: profile.major || 'Not Assigned',
    currentSemester: profile.currentSemester ?? 'N/A',
    academicStanding: profile.academicStanding || 'Not Set',
    assignedAdvisor: advisorInfo.fullName || 'Unassigned',
    advisorId: advisorInfo._id || advisorInfo.id || null,
    workflowStatus,
    blockingStep: calculateBlockingStep(profile),
    lastUpdateTime: profile.lastWorkflowUpdate || profile.updatedAt || new Date().toISOString(),
    accountStatus: userInfo.accountStatus || profile.accountStatus || 'active',
  };
}

function studentTypeLabel(role) {
  if (role === ROLES.ADVISING_STUDENT) {
    return 'Advising Student';
  }
  return 'Normal Student';
}

function matchesStudentSearch(student, searchText) {
  const searchable = [
    student.studentId,
    student.user?.fullName,
    student.user?.email,
    student.major,
    student.email,
    student.fullName,
  ].filter(Boolean).join(' ');

  return searchable.toLowerCase().includes(searchText.toLowerCase());
}

export async function listStudentsDirectory(rawQuery = {}) {
  const { search, studentType, assignedAdvisor, major, currentSemester, academicStanding, workflowStatus, blockingStep, accountStatus } = rawQuery;

  if (mongoose.connection.readyState !== 1) {
    const profiles = [...getFallbackProfiles()].map((profile) => {
      const user = getFallbackUsers().find((entry) => String(entry._id || entry.id) === String(profile.user));
      const advisor = getFallbackUsers().find((entry) => String(entry._id || entry.id) === String(profile.advisor));
      return { ...profile, user, advisor };
    });

    const filtered = profiles.filter((student) => {
      const profile = serializeStudentEntry(student);
      if (search && !matchesStudentSearch(student, search)) {
        return false;
      }
      if (studentType && studentType !== 'all' && student.studentType !== studentType) {
        return false;
      }
      if (assignedAdvisor && assignedAdvisor !== 'all' && String(student.advisor) !== String(assignedAdvisor)) {
        return false;
      }
      if (major && major !== 'all' && student.major !== major) {
        return false;
      }
      if (currentSemester && currentSemester !== 'all' && Number(student.currentSemester) !== Number(currentSemester)) {
        return false;
      }
      if (academicStanding && academicStanding !== 'all' && String(student.academicStanding).toLowerCase() !== String(academicStanding).toLowerCase()) {
        return false;
      }
      if (workflowStatus && workflowStatus !== 'all' && profile.workflowStatus !== workflowStatus) {
        return false;
      }
      if (blockingStep && blockingStep !== 'all' && profile.blockingStep !== blockingStep) {
        return false;
      }
      if (accountStatus && accountStatus !== 'all' && String(student.user?.accountStatus || 'active').toLowerCase() !== String(accountStatus).toLowerCase()) {
        return false;
      }
      return true;
    });

    return filtered.map((student) => serializeStudentEntry(student));
  }

  const filter = {};
  if (studentType && studentType !== 'all') {
    filter.studentType = studentType;
  }
  if (major && major !== 'all') {
    filter.major = major;
  }
  if (currentSemester && currentSemester !== 'all') {
    filter.currentSemester = Number(currentSemester);
  }
  if (academicStanding && academicStanding !== 'all') {
    filter.academicStanding = academicStanding;
  }
  if (assignedAdvisor && assignedAdvisor !== 'all') {
    filter.advisor = assignedAdvisor;
  }

  const profiles = await StudentProfile.find(filter)
    .populate('user', 'fullName email role accountStatus')
    .populate('advisor', 'fullName email role accountStatus');

  const results = profiles
    .filter((student) => {
      const studentDetails = serializeStudentEntry(student.toObject ? student.toObject() : student);
      if (search) {
        if (!matchesStudentSearch(student.toObject ? student.toObject() : student, search)) {
          return false;
        }
      }
      if (workflowStatus && workflowStatus !== 'all' && studentDetails.workflowStatus !== workflowStatus) {
        return false;
      }
      if (blockingStep && blockingStep !== 'all' && studentDetails.blockingStep !== blockingStep) {
        return false;
      }
      if (accountStatus && accountStatus !== 'all' && String(student.user?.accountStatus || 'active').toLowerCase() !== String(accountStatus).toLowerCase()) {
        return false;
      }
      return true;
    })
    .map((student) => serializeStudentEntry(student.toObject ? student.toObject() : student));

  return results;
}

export async function getStudentByIdentifier(identifier) {
  const candidate = String(identifier).trim();
  if (!candidate) {
    return null;
  }

  if (mongoose.connection.readyState !== 1) {
    const fallback = getFallbackProfiles().find((profile) => {
      const user = getFallbackUsers().find((entry) => String(entry._id || entry.id) === String(profile.user));
      return String(profile._id || profile.id) === candidate || String(profile.studentId) === candidate || user?.email?.toLowerCase() === candidate.toLowerCase();
    });

    if (!fallback) {
      return null;
    }

    const user = getFallbackUsers().find((entry) => String(entry._id || entry.id) === String(fallback.user));
    const advisor = getFallbackUsers().find((entry) => String(entry._id || entry.id) === String(fallback.advisor));
    return { ...fallback, user, advisor };
  }

  const profile = await StudentProfile.findOne({
    $or: [{ _id: candidate }, { studentId: candidate }, { user: await findUserByEmail(candidate) ? (await findUserByEmail(candidate))._id : null }],
  }).populate('user', 'fullName email role accountStatus').populate('advisor', 'fullName email role accountStatus');

  return profile;
}
