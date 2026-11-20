import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { createNotifications } from './notificationService.js';

export const COORDINATOR_REQUEST_EVENTS = Object.freeze({
  GRADUATION_PLAN_SUBMITTED: NOTIFICATION_EVENT_TYPES.COORDINATOR_GRADUATION_PLAN_SUBMITTED,
  EXIT_EXAM_SUBMITTED: NOTIFICATION_EVENT_TYPES.COORDINATOR_EXIT_EXAM_SUBMITTED,
  MANDATORY_REMOVAL_SUBMITTED: NOTIFICATION_EVENT_TYPES.COORDINATOR_MANDATORY_REMOVAL_SUBMITTED,
  EXTRA_HOURS_SUBMITTED: NOTIFICATION_EVENT_TYPES.COORDINATOR_EXTRA_HOURS_SUBMITTED,
  FINANCIAL_REVERSAL_SUBMITTED: NOTIFICATION_EVENT_TYPES.COORDINATOR_FINANCIAL_REVERSAL_SUBMITTED,
});

export async function notifyCoordinatorsOfRequest({
  eventType,
  title,
  requestType,
  requestId,
  studentProfileId,
  advisorId,
  link,
}) {
  const [profile, coordinators, advisor] = await Promise.all([
    StudentProfile.findById(studentProfileId)
      .select('studentId user')
      .populate('user', 'fullName role')
      .lean(),
    User.find({ role: ROLES.COORDINATOR, accountStatus: 'active' }).select('_id').lean(),
    User.findById(advisorId).select('fullName').lean(),
  ]);

  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT || !coordinators.length) return [];

  return createNotifications(
    coordinators.map((coordinator) => coordinator._id),
    {
      title,
      message: `${requestType} for ${profile.user.fullName || 'an advising student'} (${profile.studentId || 'ID unavailable'}) requires Coordinator action.`,
      category: 'advising',
      eventType,
      link,
      metadata: {
        requestType,
        requestId: String(requestId),
        studentId: profile.studentId || null,
        studentProfileId: String(profile._id),
        advisorId: advisorId ? String(advisorId) : null,
        advisorName: advisor?.fullName || null,
      },
    },
  );
}
