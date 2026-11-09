import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const WEEK = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const STUDENT_ROLES = [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT];

const STATUSES_VISIBLE_TO_STUDENT = {
  [ROLES.NORMAL_STUDENT]: ['Processed'],
  [ROLES.ADVISING_STUDENT]: ['Ready for Student Review', 'Processed'],
};

const userIdOf = (user) => String(user?._id ?? user?.id ?? '');

// TO DISCUSS WITH TA: Coordinators may also view NORMAL students, since they assign them to groups (Req 30).
function studentRolesVisibleTo(viewerRole) {
  if (viewerRole === ROLES.ADVISOR) return [ROLES.ADVISING_STUDENT];
  if (viewerRole === ROLES.COORDINATOR || viewerRole === ROLES.ADMINISTRATOR) return STUDENT_ROLES;
  return [];
}

async function currentScheduleFor(profileId, statuses) {
  const filter = { studentProfile: profileId };
  if (statuses) filter.status = { $in: statuses };
  const schedules = await StudentSchedule.find(filter).sort({ updatedAt: -1 }).lean();
  if (schedules.length === 0) return null;
  const now = new Date();
  const currentTerms = await AcademicTerm.find({ 'dates.termStart': { $lte: now }, 'dates.termEnd': { $gte: now } }).select('_id').lean();
  const currentIds = new Set(currentTerms.map((term) => String(term._id)));
  return schedules.find((schedule) => currentIds.has(String(schedule.termId))) || schedules[0];
}

export function buildWeek(courses) {
  const week = WEEK.map((day) => ({ day, sessions: [] }));
  for (const course of courses || []) {
    for (const slot of course.slots || []) {
      const day = week.find((item) => item.day === slot.day);
      if (!day) continue;
      day.sessions.push({
        courseCode: course.courseCode,
        courseName: course.courseName,
        type: slot.type,
        groupNumber: slot.groupNumber,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room ?? '',
        instructor: slot.instructor ?? '',
      });
    }
  }
  return week.map((day) => ({
    ...day,
    sessions: day.sessions.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))),
    dayOff: day.sessions.length === 0,
  }));
}

function present(profile, schedule) {
  const user = profile.user || {};
  const week = schedule ? buildWeek(schedule.courses) : [];
  return {
    student: {
      _id: profile._id,
      studentId: profile.studentId,
      fullName: user.fullName,
      email: user.email,
      studentType: user.role === ROLES.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student',
      major: profile.major,
      currentSemester: profile.currentSemester,
    },
    schedule: schedule
      ? {
          term: schedule.term,
          groupNumber: schedule.groupNumber ?? null,
          status: schedule.status,
          // Reqs 80-82: this view is read-only; slot-change requests are only open before processing.
          readOnly: true,
          slotChangeRequestsOpen: schedule.status === 'Ready for Student Review',
          totalCreditHours: (schedule.courses || []).reduce((total, course) => total + (Number(course.creditHours) || 0), 0),
          courses: (schedule.courses || []).map((course) => ({ courseCode: course.courseCode, courseName: course.courseName, creditHours: course.creditHours })),
          week,
          daysOff: week.filter((day) => day.dayOff).map((day) => day.day),
        }
      : null,
  };
}

export async function getMyWeeklySchedule(viewer) {
  if (!STUDENT_ROLES.includes(viewer?.role)) throw new AppError('Only students have a personal schedule.', 403);
  const profile = await StudentProfile.findOne({ user: userIdOf(viewer) }).populate('user', 'fullName email role');
  if (!profile) throw new AppError('No student profile was found for this account.', 404);
  const schedule = await currentScheduleFor(profile._id, STATUSES_VISIBLE_TO_STUDENT[viewer.role]);
  return present(profile, schedule);
}

export async function getMyRegisteredCourses(viewer) {
  if (!STUDENT_ROLES.includes(viewer?.role)) throw new AppError('Only students have registered courses.', 403);
  const profile = await StudentProfile.findOne({ user: userIdOf(viewer) }).populate('user', 'fullName email role');
  if (!profile) throw new AppError('No student profile was found for this account.', 404);
  const schedule = await currentScheduleFor(profile._id, ['Processed']);
  const courses = (schedule?.courses || []).map((course) => ({
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: Number(course.creditHours) || 0,
  }));
  return {
    student: present(profile, null).student,
    registration: schedule
      ? {
          term: schedule.term,
          groupNumber: schedule.groupNumber ?? null,
          courses,
          courseCount: courses.length,
          totalCreditHours: courses.reduce((total, course) => total + course.creditHours, 0),
        }
      : null,
  };
}

export async function getStudentWeeklySchedule(viewer, studentProfileId) {
  if (!mongoose.isValidObjectId(studentProfileId)) throw new AppError('Student not found.', 404);
  const profile = await StudentProfile.findById(studentProfileId).populate('user', 'fullName email role');
  if (!profile || !profile.user) throw new AppError('Student not found.', 404);

  if (STUDENT_ROLES.includes(viewer?.role)) {
    if (String(profile.user._id) !== userIdOf(viewer)) throw new AppError('You can only view your own schedule.', 403);
    return present(profile, await currentScheduleFor(profile._id, STATUSES_VISIBLE_TO_STUDENT[viewer.role]));
  }

  if (!studentRolesVisibleTo(viewer?.role).includes(profile.user.role)) {
    throw new AppError('You are not allowed to view this student\'s schedule.', 403);
  }
  return present(profile, await currentScheduleFor(profile._id, null));
}

export async function searchStudents(viewer, query = '') {
  const roles = studentRolesVisibleTo(viewer?.role);
  if (roles.length === 0) throw new AppError('You are not allowed to search students.', 403);
  const text = String(query).trim();
  if (text.length < 2) return [];

  const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const users = await User.find({ role: { $in: roles }, $or: [{ fullName: pattern }, { email: pattern }] }).select('_id').limit(50).lean();
  const profiles = await StudentProfile.find({ $or: [{ studentId: pattern }, { user: { $in: users.map((user) => user._id) } }] })
    .populate('user', 'fullName email role')
    .limit(50);

  return profiles
    .filter((profile) => profile.user && roles.includes(profile.user.role))
    .slice(0, 20)
    .map((profile) => ({
      _id: profile._id,
      studentId: profile.studentId,
      fullName: profile.user.fullName,
      email: profile.user.email,
      studentType: profile.user.role === ROLES.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student',
      major: profile.major,
      currentSemester: profile.currentSemester,
    }));
}
