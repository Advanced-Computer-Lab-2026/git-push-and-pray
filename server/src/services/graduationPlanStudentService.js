import mongoose from 'mongoose';
import GraduationPlan from '../models/GraduationPlan.js';
import StudentProfile from '../models/StudentProfile.js';
import { GRADUATION_PLAN_STATUSES } from '../constants/graduationPlan.js';
import { AppError } from '../utils/AppError.js';

export async function getMyAcceptedGraduationPlan(userId) {
  const id = String(userId ?? '');
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }

  const profile = await StudentProfile.findOne({ user: id }).select('_id').lean();
  if (!profile) {
    throw new AppError('Advising student profile not found.', 404);
  }

  const plan = await GraduationPlan.findOne({
    student: profile._id,
    status: GRADUATION_PLAN_STATUSES.ACCEPTED,
  })
    .sort({ reviewedAt: -1, submittedAt: -1, createdAt: -1, _id: -1 })
    .populate('advisor', 'fullName email')
    .lean();

  if (!plan) {
    throw new AppError('You do not have an accepted graduation plan yet.', 404);
  }

  const advisor = plan.advisor && typeof plan.advisor === 'object' ? plan.advisor : null;
  return {
    plan: {
      id: String(plan._id),
      status: plan.status,
      submittedAt: plan.submittedAt ?? null,
      acceptedAt: plan.reviewedAt ?? null,
      responseNote: plan.responseNote ?? '',
      totalRemainingCreditHours: plan.totalRemainingCreditHours ?? null,
      remainingCourses: Array.isArray(plan.remainingCourses) ? plan.remainingCourses : [],
      advisor: advisor
        ? {
            id: String(advisor._id),
            fullName: advisor.fullName ?? '',
            email: advisor.email ?? '',
          }
        : null,
    },
  };
}
