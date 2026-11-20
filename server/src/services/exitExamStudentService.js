import mongoose from 'mongoose';
import ExitExamRequest from '../models/ExitExamRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import { AppError } from '../utils/AppError.js';

export async function listMyExitExamRequests(userId) {
  const id = String(userId ?? '');
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }

  const profile = await StudentProfile.findOne({ user: id }).select('_id').lean();
  if (!profile) {
    throw new AppError('Advising student profile not found.', 404);
  }

  const documents = await ExitExamRequest.find({ student: profile._id })
    .sort({ submittedAt: -1, createdAt: -1, _id: -1 })
    .populate('course', 'code name')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email')
    .lean();

  return {
    requests: documents.map((request) => {
      const course = request.course && typeof request.course === 'object' ? request.course : null;
      const advisor = request.advisor && typeof request.advisor === 'object' ? request.advisor : null;
      const reviewer =
        request.reviewedBy && typeof request.reviewedBy === 'object' ? request.reviewedBy : null;

      return {
        id: String(request._id),
        status: request.status,
        reason: request.reason,
        responseNote: request.responseNote ?? '',
        submittedAt: request.submittedAt ?? request.createdAt ?? null,
        reviewedAt: request.reviewedAt ?? null,
        course: course
          ? {
              id: String(course._id),
              code: course.code ?? '',
              name: course.name ?? '',
            }
          : null,
        advisor: advisor
          ? {
              id: String(advisor._id),
              fullName: advisor.fullName ?? '',
              email: advisor.email ?? '',
            }
          : null,
        coordinator: reviewer
          ? {
              id: String(reviewer._id),
              fullName: reviewer.fullName ?? '',
              email: reviewer.email ?? '',
            }
          : null,
      };
    }),
  };
}
