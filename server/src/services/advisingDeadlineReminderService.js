import AcademicTerm from '../models/AcademicTerm.js';
import AdvisingDeadlineReminder from '../models/AdvisingDeadlineReminder.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { createNotification } from './notificationService.js';

const WINDOW_HOURS = 48;
const OPEN_FILTER = { workflowStatus: { $ne: 'Processed' } };

function reminderWindow(deadline, now) {
  const remainingMs = deadline.getTime() - now.getTime();
  if (remainingMs <= 0 || remainingMs > WINDOW_HOURS * 60 * 60 * 1000) return null;
  return remainingMs <= 24 * 60 * 60 * 1000 ? '24h' : '48h';
}

async function notifyOnce({ termId, recipientId, window, title, message, link, metadata }) {
  try {
    await AdvisingDeadlineReminder.create({
      term: termId,
      recipient: recipientId,
      reminderWindow: window,
      sentAt: new Date(),
    });
  } catch (error) {
    if (error?.code === 11000) return false;
    throw error;
  }

  try {
    await createNotification({
      recipient: recipientId,
      title,
      message,
      category: 'advising',
      eventType: 'advising_deadline_reminder',
      metadata: { ...metadata, reminderWindow: window, termId: String(termId) },
      link,
    });
  } catch (error) {
    try {
      await AdvisingDeadlineReminder.deleteOne({
        term: termId,
        recipient: recipientId,
        reminderWindow: window,
      });
    } catch (cleanupError) {
      console.error('[Req 121] Failed to release reminder deduplication record:', cleanupError);
    }
    throw error;
  }
  return true;
}

async function openAdvisingProfiles(advisorId = null) {
  const filter = advisorId ? { ...OPEN_FILTER, advisor: advisorId } : OPEN_FILTER;
  const profiles = await StudentProfile.find(filter)
    .populate('user', 'fullName role')
    .populate('advisor', 'fullName role accountStatus advisingStatus')
    .lean();
  return profiles.filter(
    (profile) =>
      profile.user?.role === ROLES.ADVISING_STUDENT &&
      profile.workflowStatus !== 'Processed',
  );
}

export async function checkAdvisingDeadlineReminders(now = new Date()) {
  const terms = await AcademicTerm.find({
    status: { $in: ['Active', 'Upcoming'] },
    'dates.advisingDeadline': { $gt: now, $lte: new Date(now.getTime() + WINDOW_HOURS * 60 * 60 * 1000) },
  }).select('_id academicYear season dates.advisingDeadline').lean();

  let created = 0;
  for (const term of terms) {
    const deadline = new Date(term.dates.advisingDeadline);
    const window = reminderWindow(deadline, now);
    if (!window) continue;

    const profiles = await openAdvisingProfiles();
    const countsByAdvisor = new Map();
    for (const profile of profiles) {
      const advisor = profile.advisor;
      if (
        advisor?.role !== ROLES.ADVISOR ||
        advisor.accountStatus !== 'active' ||
        advisor.advisingStatus === 'removed'
      ) continue;
      const id = String(advisor._id);
      countsByAdvisor.set(id, {
        advisor,
        count: (countsByAdvisor.get(id)?.count || 0) + 1,
      });
    }

    for (const [advisorId, { count }] of countsByAdvisor) {
      const sent = await notifyOnce({
        termId: term._id,
        recipientId: advisorId,
        window,
        title: `Advising deadline in ${window}`,
        message: `${count} assigned advising schedule${count === 1 ? ' remains' : 's remain'} open for ${term.season} ${term.academicYear}.`,
        link: '/advisor/students?advisorId=me&openOnly=true',
        metadata: { openScheduleCount: count, recipientRole: 'advisor' },
      });
      if (sent) created += 1;
    }

    const coordinators = await User.find({ role: ROLES.COORDINATOR, accountStatus: 'active' }).select('_id').lean();
    for (const recipient of coordinators) {
      const sent = await notifyOnce({
        termId: term._id,
        recipientId: recipient._id,
        window,
        title: `Advising deadline in ${window}`,
        message: `${profiles.length} advising schedule${profiles.length === 1 ? ' remains' : 's remain'} open across the system for ${term.season} ${term.academicYear}.`,
        link: '/students?openOnly=true',
        metadata: { openScheduleCount: profiles.length, recipientRole: 'coordinator' },
      });
      if (sent) created += 1;
    }
  }
  return { termsChecked: terms.length, notificationsCreated: created };
}

export async function getAdvisingDeadlineSummary(user) {
  const term = await AcademicTerm.findOne({
    status: { $in: ['Active', 'Upcoming'] },
    'dates.advisingDeadline': { $gt: new Date() },
  }).sort({ 'dates.advisingDeadline': 1 }).select('academicYear season dates.advisingDeadline').lean();

  if (!term) return { term: null, openScheduleCount: 0 };
  const advisorId = user?.role === ROLES.ADVISOR ? user._id ?? user.id : null;
  const profiles = await openAdvisingProfiles(advisorId);
  return {
    term: {
      academicYear: term.academicYear,
      season: term.season,
      advisingDeadline: term.dates.advisingDeadline,
    },
    openScheduleCount: profiles.length,
    link: user?.role === ROLES.ADVISOR
      ? '/advisor/students?advisorId=me&openOnly=true'
      : '/students?openOnly=true',
  };
}
