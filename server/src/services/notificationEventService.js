import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { createNotification } from './notificationService.js';

export const ADVISOR_NOTIFICATION_EVENTS = Object.freeze({
  STUDENT_ASSIGNED: 'advisor_student_assigned',
  SLOT_CHANGE_SUBMITTED: 'advisor_slot_change_submitted',
  SLOT_CHANGE_WITHDRAWN: 'advisor_slot_change_withdrawn',
});

export async function notifyAdvisorStudentAssigned({ advisorId, studentProfileId, studentId, studentName, userId }) {
  if (!advisorId || !studentProfileId || !userId) return null;
  return createNotification({
    recipient: advisorId,
    title: 'Advising student assigned',
    message: `${studentName || 'A student'} (${studentId || 'ID unavailable'}) has been assigned to you.`,
    category: 'advising',
    eventType: ADVISOR_NOTIFICATION_EVENTS.STUDENT_ASSIGNED,
    metadata: { studentId: studentId || null, studentProfileId: String(studentProfileId) },
    link: `/advisor/students/${encodeURIComponent(String(userId))}`,
  });
}

/**
 * Slot-change request routes are not present yet. Their eventual submit/withdraw handlers
 * can call this helper; it resolves the recipient from the student's current assignment.
 */
export async function notifyCurrentAdvisorOfSlotChange({ studentProfileId, requestId, action }) {
  if (!['submitted', 'withdrawn'].includes(action)) {
    throw new AppError('Slot-change notification action must be submitted or withdrawn.', 400);
  }
  const eventType =
    action === 'withdrawn'
      ? ADVISOR_NOTIFICATION_EVENTS.SLOT_CHANGE_WITHDRAWN
      : ADVISOR_NOTIFICATION_EVENTS.SLOT_CHANGE_SUBMITTED;
  const profile = await StudentProfile.findById(studentProfileId)
    .select('advisor studentId user')
    .populate('user', 'fullName role')
    .populate('advisor', 'fullName role accountStatus advisingStatus')
    .lean();

  if (
    profile?.user?.role !== ROLES.ADVISING_STUDENT ||
    profile?.advisor?.role !== ROLES.ADVISOR ||
    profile.advisor.accountStatus !== 'active' ||
    profile.advisor.advisingStatus === 'removed'
  ) {
    return null;
  }

  const withdrawn = action === 'withdrawn';
  return createNotification({
    recipient: profile.advisor._id,
    title: withdrawn ? 'Slot-change request withdrawn' : 'New slot-change request',
    message: `${profile.user.fullName || 'An advising student'} (${profile.studentId || 'ID unavailable'}) ${
      withdrawn ? 'withdrew' : 'submitted'
    } a slot-change request.`,
    category: 'advising',
    eventType,
    metadata: {
      studentId: profile.studentId || null,
      studentProfileId: String(profile._id),
      requestId: requestId ? String(requestId) : null,
    },
    link: `/advisor/students/${encodeURIComponent(String(profile.user._id))}`,
  });
}
