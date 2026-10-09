import { AppError } from './AppError.js';
import { DAYS } from '../models/scheduleSchemas.js';

export const normalizeCode = (code) => String(code).replace(/\s+/g, ' ').trim().toLowerCase();

export const sumCreditHours = (items = []) =>
  items.reduce((total, item) => total + (item.creditHours ?? 0), 0);

const toMinutes = (time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const byStartTime = (a, b) => toMinutes(a.startTime) - toMinutes(b.startTime);

// { lecture: [...], tutorial: [...], lab: [...] }, each sorted by day then time
export const groupSlotsByType = (slots = []) => {
  const dayOrder = (slot) => DAYS.indexOf(slot.day);
  const sorted = [...slots].sort((a, b) => dayOrder(a) - dayOrder(b) || byStartTime(a, b));
  return {
    lecture: sorted.filter((slot) => slot.type === 'lecture'),
    tutorial: sorted.filter((slot) => slot.type === 'tutorial'),
    lab: sorted.filter((slot) => slot.type === 'lab'),
  };
};

// { Saturday: [entry, ...], Sunday: [...], ... } - empty array = day off
export const buildWeeklySchedule = (courses = []) => {
  const week = Object.fromEntries(DAYS.map((day) => [day, []]));
  for (const course of courses) {
    for (const slot of course.slots ?? []) {
      week[slot.day].push({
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
  for (const day of DAYS) week[day].sort(byStartTime);
  return week;
};

// auth middleware may attach either _id or id to req.user
export const currentUserId = (req) => {
  const id = req.user?._id ?? req.user?.id;
  if (!id) throw new AppError('You must be logged in.', 401);
  return id;
};
