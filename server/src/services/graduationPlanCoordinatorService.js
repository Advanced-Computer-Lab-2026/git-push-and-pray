import GraduationPlan from '../models/GraduationPlan.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { GRADUATION_PLAN_STATUSES } from '../constants/graduationPlan.js';
import { AppError } from '../utils/AppError.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { safeDispatchNotification } from './notificationService.js';
import {
  validateGraduationPlanDecisionBody,
  validateGraduationPlanId,
  validateGraduationPlanSearchQuery,
} from '../validators/graduationPlanValidators.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const populatePlan = (query) =>
  query
    .populate({
      path: 'student',
      select: 'studentId major user',
      populate: { path: 'user', select: 'fullName email' },
    })
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email');

function presentPlan(doc) {
  const student = doc.student && typeof doc.student === 'object' ? doc.student : null;
  const studentUser = student?.user && typeof student.user === 'object' ? student.user : null;
  const advisor = doc.advisor && typeof doc.advisor === 'object' ? doc.advisor : null;
  const reviewer = doc.reviewedBy && typeof doc.reviewedBy === 'object' ? doc.reviewedBy : null;

  return {
    id: String(doc._id),
    status: doc.status,
    submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    student: student
      ? {
          id: String(student._id),
          studentId: student.studentId ?? '',
          fullName: studentUser?.fullName ?? '',
          email: studentUser?.email ?? '',
          major: student.major ?? '',
        }
      : { id: String(doc.student) },
    advisor: advisor
      ? {
          id: String(advisor._id),
          fullName: advisor.fullName ?? '',
          email: advisor.email ?? '',
        }
      : { id: String(doc.advisor) },
    lastDecision: doc.lastDecision ?? null,
    responseNote: doc.responseNote ?? '',
    reviewedAt: doc.reviewedAt ?? null,
    reviewedBy: reviewer
      ? {
          id: String(reviewer._id),
          fullName: reviewer.fullName ?? '',
          email: reviewer.email ?? '',
        }
      : null,
  };
}

export async function searchSubmittedGraduationPlans(query = {}) {
  const search = validateGraduationPlanSearchQuery(query);
  const filter = { status: GRADUATION_PLAN_STATUSES.SUBMITTED };

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const [matchingStudents, matchingAdvisors] = await Promise.all([
      StudentProfile.find({ studentId: regex }).select('_id').lean(),
      User.find({ $or: [{ fullName: regex }, { email: regex }] })
        .select('_id')
        .lean(),
    ]);

    filter.$or = [
      { student: { $in: matchingStudents.map((student) => student._id) } },
      { advisor: { $in: matchingAdvisors.map((advisor) => advisor._id) } },
    ];
  }

  const plans = await populatePlan(
    GraduationPlan.find(filter).sort({ submittedAt: -1, createdAt: -1, _id: -1 }),
  ).lean();

  return {
    plans: plans.map(presentPlan),
    total: plans.length,
  };
}

async function decideGraduationPlan(planId, coordinatorId, decision, body) {
  const id = validateGraduationPlanId(planId);
  const responseNote = validateGraduationPlanDecisionBody(body);
  if (!OBJECT_ID.test(String(coordinatorId ?? ''))) {
    throw new AppError('Authentication is required.', 401);
  }

  const submitted = await GraduationPlan.exists({
    _id: id,
    status: GRADUATION_PLAN_STATUSES.SUBMITTED,
  });
  if (!submitted) {
    const accepted = await GraduationPlan.exists({
      _id: id,
      status: GRADUATION_PLAN_STATUSES.ACCEPTED,
    });
    if (accepted) {
      throw new AppError('This graduation plan has already been reviewed.', 409);
    }
    throw new AppError('Submitted graduation plan not found.', 404);
  }

  const status =
    decision === 'Accepted' ? GRADUATION_PLAN_STATUSES.ACCEPTED : GRADUATION_PLAN_STATUSES.DRAFT;
  const plan = await populatePlan(
    GraduationPlan.findOneAndUpdate(
      { _id: id, status: GRADUATION_PLAN_STATUSES.SUBMITTED },
      {
        $set: {
          status,
          lastDecision: decision,
          responseNote,
          reviewedBy: coordinatorId,
          reviewedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    ),
  ).lean();

  if (!plan) {
    throw new AppError('This graduation plan was already reviewed by another Coordinator.', 409);
  }

  // Req 52: once no submitted plan awaits a decision, the student no longer has a pending graduation plan.
  const studentProfileId = plan.student?._id ?? plan.student;
  if (studentProfileId) {
    const stillPending = await GraduationPlan.exists({
      student: studentProfileId,
      status: GRADUATION_PLAN_STATUSES.SUBMITTED,
    });
    if (!stillPending) {
      await StudentProfile.updateOne(
        { _id: studentProfileId },
        { $pull: { pendingRequestTypes: 'Graduation Plan' } },
      );
    }
  }

  const studentUserId = plan.student?.user?._id;
  if (decision === 'Accepted') {
    await safeDispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.GRADUATION_PLAN_ACCEPTED,
      recipientId: studentUserId,
      resourceId: plan._id,
    });
  } else {
    // Req 117: the student is told about every graduation-plan decision; the Advisor also
    // gets the plan back in their drafts.
    await safeDispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.GRADUATION_PLAN_REJECTED,
      recipientId: studentUserId,
      resourceId: plan._id,
    });
    await safeDispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.ADVISOR_GRADUATION_PLAN_REJECTED,
      recipientId: plan.advisor?._id,
      resourceId: plan._id,
    });
  }

  return { plan: presentPlan(plan) };
}

export function acceptGraduationPlan(planId, coordinatorId, body) {
  return decideGraduationPlan(planId, coordinatorId, 'Accepted', body);
}

export function rejectGraduationPlan(planId, coordinatorId, body) {
  return decideGraduationPlan(planId, coordinatorId, 'Rejected', body);
}