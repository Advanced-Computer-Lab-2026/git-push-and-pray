import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import { COORDINATOR_DECISIONS, EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';
import { AppError } from '../utils/AppError.js';

// Req 88: an Advising Student views their Coordinator-approved extra-hours requests with the
// courses, credit hours, price per hour, subtotals and total cost. Students only ever see their own.

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

const personOf = (user) => (user && typeof user === 'object' ? { id: String(user._id), fullName: user.fullName ?? null, email: user.email ?? null } : null);

const termOf = (term) =>
  term && typeof term === 'object' && term.academicYear
    ? { id: String(term._id), academicYear: term.academicYear, season: term.season, label: `${term.season} ${term.academicYear}` }
    : null;

// Subtotals and the total are recalculated from hours x price so the student always sees consistent figures.
export function presentApprovedRequest(request) {
  const courses = (request.courses || []).map((item) => {
    const creditHours = Number(item.creditHours) || 0;
    const pricePerHour = Number(item.pricePerHour) || 0;
    return {
      courseId: item.course ? String(item.course) : null,
      code: item.code,
      name: item.name,
      creditHours,
      isRepeated: Boolean(item.isRepeated),
      pricePerHour,
      subtotal: roundMoney(creditHours * pricePerHour),
    };
  });

  return {
    id: String(request._id),
    term: termOf(request.term),
    advisor: personOf(request.advisor),
    courses,
    totalHours: courses.reduce((sum, item) => sum + item.creditHours, 0),
    totalCost: roundMoney(courses.reduce((sum, item) => sum + item.subtotal, 0)),
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    coordinatorDecision: request.coordinatorDecision,
    coordinatorNote: request.coordinatorNote || '',
    decidedBy: personOf(request.decidedBy),
    decidedAt: request.decidedAt ?? null,
    status: request.status,
    settlementOption: request.settlementOption ?? null,
    settlementStatus: request.settlementStatus,
    submittedAt: request.createdAt ?? null,
  };
}

function ensureReady(userId) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (mongoose.connection.readyState !== 1) throw new AppError('Database is not connected.', 503);
}

const approvedQuery = (filter) =>
  ExtraHoursRequest.find(filter)
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'decidedBy', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .sort({ decidedAt: -1, _id: -1 })
    .lean();

export async function listApprovedRequestsForStudent(userId) {
  ensureReady(userId);
  const requests = await approvedQuery({ student: userId, coordinatorDecision: COORDINATOR_DECISIONS.APPROVED });
  return requests.map(presentApprovedRequest);
}

export async function getApprovedRequestForStudent(userId, requestId) {
  ensureReady(userId);
  if (!mongoose.isValidObjectId(requestId)) throw new AppError('Invalid extra-hours request ID.', 400);
  // Filtering by the student and the decision means another student's request, or one that is not
  // approved, is reported as not found rather than revealing that it exists.
  const [request] = await approvedQuery({
    _id: requestId,
    student: userId,
    coordinatorDecision: COORDINATOR_DECISIONS.APPROVED,
  });
  if (!request) throw new AppError('Approved extra-hours request not found.', 404);
  return presentApprovedRequest(request);
}
