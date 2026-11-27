// Requirements 103-107, 110 and 111: graduation plan lifecycle.
// Drafts are private to their creating Advisor (Req 106); Submitted plans are
// read-only and visible to the Coordinator (Reqs 107/110); the Coordinator can
// filter them by status, Advisor and submission date (Req 111).
import ExitExamRequest from '../models/ExitExamRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import {
  DRAFT,
  MAX_PLAN_TERMS,
  PENDING_TYPE_GRADUATION_PLAN,
  PLAN_SEASONS,
  PLAN_STATUSES,
  SUBMITTED,
} from '../constants/graduation.js';
import {
  allowanceForPlanTerm,
  allowedSeasonsFor,
  computeGraduationStatus,
  graduationTermKey,
  nextPlanTerms,
  validateGraduationPlan,
} from './graduationRulesService.js';
import { COORDINATOR_REQUEST_EVENTS, notifyCoordinatorsOfRequest } from './coordinatorNotificationService.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Accepts the profile id, the user id, or the GUC student id (like Reqs 61/64).
async function findAdvisingStudent(id) {
  const key = String(id ?? '').trim();
  const filter = OBJECT_ID.test(key)
    ? { $or: [{ _id: key }, { user: key }] }
    : /^\d{2}-\d{4,5}$/.test(key)
      ? { studentId: key }
      : null;
  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);
  const profile = await StudentProfile.findOne(filter).populate('user', 'role fullName email').lean();
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }
  return profile;
}

function parseTerms(rawTerms) {
  if (rawTerms === undefined || rawTerms === null) return [];
  if (!Array.isArray(rawTerms) || rawTerms.length > MAX_PLAN_TERMS) {
    throw new AppError(`terms must be an array of at most ${MAX_PLAN_TERMS} target terms.`, 400);
  }
  return rawTerms.map((term) => {
    const season = String(term?.season ?? '').trim();
    const academicYear = String(term?.academicYear ?? '').trim();
    if (!PLAN_SEASONS.includes(season) || !academicYear) {
      throw new AppError('Each term needs a Winter/Spring/Summer season and an academicYear.', 400);
    }
    return { season, academicYear };
  });
}

function parseAssignments(rawAssignments) {
  if (rawAssignments === undefined || rawAssignments === null) return [];
  if (!Array.isArray(rawAssignments)) throw new AppError('assignments must be an array.', 400);
  return rawAssignments.map((item) => {
    const courseId = String(item?.courseId ?? '').trim();
    const season = String(item?.season ?? '').trim();
    const academicYear = String(item?.academicYear ?? '').trim();
    if (!OBJECT_ID.test(courseId)) throw new AppError('Every assignment needs a valid courseId.', 400);
    if (!PLAN_SEASONS.includes(season) || !academicYear) {
      throw new AppError('Every assignment needs a season (Winter/Spring/Summer) and an academicYear.', 400);
    }
    return { course: courseId, season, academicYear };
  });
}

const studentBrief = (profile) =>
  profile
    ? {
        id: String(profile._id),
        studentId: profile.studentId ?? '',
        fullName: profile.user?.fullName ?? '',
        email: profile.user?.email ?? '',
        major: profile.major ?? '',
        faculty: profile.faculty ?? '',
        currentSemester: profile.currentSemester ?? null,
      }
    : null;

function presentPlan(doc, { detailed = false } = {}) {
  const profile = typeof doc.student === 'object' && doc.student ? doc.student : null;
  const advisor = typeof doc.advisor === 'object' && doc.advisor ? doc.advisor : null;
  const base = {
    id: String(doc._id),
    status: doc.status,
    student: profile ? studentBrief(profile) : { id: doc.student ? String(doc.student) : '' },
    advisor: advisor
      ? { id: String(advisor._id), fullName: advisor.fullName ?? '', email: advisor.email ?? '' }
      : { id: doc.advisor ? String(doc.advisor) : '' },
    terms: (doc.terms ?? []).map((term) => ({ season: term.season, academicYear: term.academicYear })),
    assignments: (doc.assignments ?? []).map((item) => ({
      courseId: item.course ? String(item.course._id ?? item.course) : '',
      courseCode: item.course?.code ?? '',
      courseName: item.course?.name ?? '',
      creditHours: Number(item.course?.creditHours) || 0,
      season: item.season,
      academicYear: item.academicYear,
      termKey: graduationTermKey(item),
    })),
    exitExamOverride: doc.exitExamOverride?.course
      ? {
          requestId: doc.exitExamOverride.request ? String(doc.exitExamOverride.request) : null,
          courseId: String(doc.exitExamOverride.course._id ?? doc.exitExamOverride.course),
          courseCode: doc.exitExamOverride.course?.code ?? '',
        }
      : null,
    submittedAt: doc.submittedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
  if (detailed && profile) {
    const totals = new Map();
    for (const item of base.assignments) {
      totals.set(item.termKey, (totals.get(item.termKey) ?? 0) + item.creditHours);
    }
    base.termSummaries = base.terms.map((term, index) => ({
      ...term,
      termKey: graduationTermKey(term),
      creditHours: totals.get(graduationTermKey(term)) ?? 0,
      limit: allowanceForPlanTerm(profile, index).maxAllowedHours,
    }));
    base.responseNote = doc.responseNote ?? '';
  }
  return base;
}

const populatePlan = (query) =>
  query
    .populate({
      path: 'student',
      select: 'studentId major faculty currentSemester gpa academicStanding approvedMandatoryCourseRemovals user',
      populate: { path: 'user', select: 'fullName email' },
    })
    .populate('advisor', 'fullName email')
    .populate('assignments.course', 'code name creditHours courseType')
    .populate('exitExamOverride.course', 'code name')
    .populate('exitExamOverride.request', 'status responseNote');

async function loadOwnedDraft(viewerId, planId) {
  if (!OBJECT_ID.test(String(planId ?? ''))) throw new AppError('Invalid graduation plan ID.', 400);
  const plan = await GraduationPlan.findById(planId).lean();
  if (!plan) throw new AppError('Graduation plan not found.', 404);
  if (String(plan.advisor) !== String(viewerId)) {
    throw new AppError('Only the Advisor who created a graduation plan can change it.', 403);
  }
  return plan;
}

async function approvedExamsFor(profileId) {
  return ExitExamRequest.find({ student: profileId, status: 'Approved' }).select('_id course').lean();
}

// --- Req 103 builder data: what is still missing and where it may go ---
export async function getStudentGraduationStatus(studentIdRef) {
  const profile = await findAdvisingStudent(studentIdRef);
  const [status, nextTerms] = await Promise.all([computeGraduationStatus(profile), nextPlanTerms()]);
  return {
    student: studentBrief(profile),
    nextTerms: nextTerms.map((term, index) => ({
      ...term,
      termKey: graduationTermKey(term),
      creditLimit: allowanceForPlanTerm(profile, index).maxAllowedHours,
    })),
    remainingCourses: status.remaining.map((course) => ({
      id: String(course._id),
      code: course.code,
      name: course.name,
      creditHours: Number(course.creditHours) || 0,
      recommendedSemester: course.recommendedSemester ?? null,
      allowedSeasons: allowedSeasonsFor(course),
      prerequisites: (course.prerequisites ?? []).map(String),
      failed: status.failedRemaining.some((item) => String(item._id) === String(course._id)),
    })),
    failedRemainingCourses: status.failedRemaining.map((course) => ({
      id: String(course._id),
      code: course.code,
      name: course.name,
      creditHours: Number(course.creditHours) || 0,
    })),
    remainingHours: status.remainingHours,
  };
}

// --- Reqs 103/106: create a plan (always starts as a private Draft) ---
export async function createPlan(advisorId, body) {
  const profile = await findAdvisingStudent(body?.studentId);
  const terms = parseTerms(body?.terms);
  const assignments = parseAssignments(body?.assignments);

  const plan = await GraduationPlan.create({
    student: profile._id,
    advisor: advisorId,
    status: DRAFT,
    terms,
    assignments,
  });
  const created = await populatePlan(GraduationPlan.findById(plan._id)).lean();
  return { plan: presentPlan(created, { detailed: true }), isDraft: true };
}

// --- Req 104: update own Draft ---
export async function updatePlan(advisorId, planId, body) {
  const existing = await loadOwnedDraft(advisorId, planId);
  if (existing.status !== DRAFT) {
    throw new AppError('A submitted graduation plan cannot be updated.', 409);
  }
  const terms = parseTerms(body?.terms ?? existing.terms);
  const assignments = parseAssignments(body?.assignments ?? existing.assignments);
  await GraduationPlan.updateOne({ _id: planId }, { $set: { terms, assignments } }, { runValidators: true });
  const updated = await populatePlan(GraduationPlan.findById(planId)).lean();
  return { plan: presentPlan(updated, { detailed: true }) };
}

// --- Req 105: delete own Draft ---
export async function deletePlan(advisorId, planId) {
  const existing = await loadOwnedDraft(advisorId, planId);
  if (existing.status !== DRAFT) {
    throw new AppError('A submitted graduation plan cannot be deleted.', 409);
  }
  await GraduationPlan.deleteOne({ _id: planId });
  return { id: String(planId) };
}

// --- Req 107: submit a finalized plan ---
export async function submitPlan(advisorId, planId) {
  const existing = await loadOwnedDraft(advisorId, planId);
  if (existing.status !== DRAFT) {
    throw new AppError('Only a draft graduation plan can be submitted.', 409);
  }
  const profile = await StudentProfile.findById(existing.student)
    .populate('user', 'role fullName email')
    .lean();
  if (!profile) throw new AppError('The plan references a missing student.', 404);

  const exams = await approvedExamsFor(profile._id);
  const validation = await validateGraduationPlan({
    profile,
    terms: existing.terms,
    assignments: existing.assignments.map((item) => ({
      courseId: String(item.course),
      termKey: graduationTermKey(item),
    })),
    approvedExams: exams,
  });

  if (!validation.ok) {
    const error = new AppError('The graduation plan cannot be submitted yet.', 422);
    error.data = { errors: validation.errors };
    throw error;
  }

  await GraduationPlan.updateOne(
    { _id: planId },
    {
      $set: {
        status: SUBMITTED,
        submittedAt: new Date(),
        exitExamOverride: validation.exitExamOverride ?? { request: null, course: null },
        // Submitted plans are read-only (Req 107); Req 113 decision fields start clean.
        responseNote: '',
        reviewedBy: null,
        reviewedAt: null,
      },
    },
  );
  await StudentProfile.updateOne(
    { _id: profile._id },
    { $addToSet: { pendingRequestTypes: PENDING_TYPE_GRADUATION_PLAN } },
  );

  // Req 120: a submitted plan requires Coordinator review, so notify active Coordinators.
  let notificationWarning = null;
  try {
    await notifyCoordinatorsOfRequest({
      eventType: COORDINATOR_REQUEST_EVENTS.GRADUATION_PLAN_SUBMITTED,
      title: 'Graduation plan submitted',
      requestType: 'Graduation plan',
      requestId: planId,
      studentProfileId: profile._id,
      advisorId,
      link: `/graduation-plans?planId=${encodeURIComponent(String(planId))}`,
    });
  } catch (error) {
    console.error('[Req 120] Failed to notify Coordinators about graduation plan submission:', error);
    notificationWarning = 'The plan was submitted, but Coordinator notifications could not be sent.';
  }

  const submitted = await populatePlan(GraduationPlan.findById(planId)).lean();
  return { plan: presentPlan(submitted, { detailed: true }), notificationWarning };
}

function parseDate(value, endOfDay = false) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    if (Number.isNaN(parsed.getTime())) throw new AppError('Invalid date filter.', 400);
    return parsed;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new AppError('Invalid date filter.', 400);
  return parsed;
}

// --- Reqs 110/111: listing with role visibility and Coordinator filters ---
export async function listPlans(viewer, query = {}) {
  const viewerId = String(viewer?._id ?? viewer?.id ?? '');
  const isCoordinator = viewer?.role === ROLES.COORDINATOR;
  const filter = {};

  if (isCoordinator) {
    // Req 111: private drafts are excluded from the Coordinator's view.
    const status = String(query.status ?? '').trim();
    if (status && status.toLowerCase() !== 'all') {
      if (!PLAN_STATUSES.includes(status) || status === DRAFT) {
        throw new AppError('status must be Submitted, Accepted or Rejected.', 400);
      }
      filter.status = status;
    } else {
      filter.status = { $ne: DRAFT };
    }
    const advisorId = String(query.advisorId ?? '').trim();
    if (advisorId && advisorId.toLowerCase() !== 'all') {
      if (!OBJECT_ID.test(advisorId)) throw new AppError('advisorId must be a valid ID.', 400);
      filter.advisor = advisorId;
    }
    const from = parseDate(String(query.submittedFrom ?? '').trim());
    const to = parseDate(String(query.submittedTo ?? '').trim(), true);
    if (from || to) {
      if (from && to && from > to) throw new AppError('submittedFrom must be before or equal to submittedTo.', 400);
      filter.submittedAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    }
  } else {
    // Req 110: an Advisor sees their own plans (their drafts are included for themselves).
    filter.advisor = viewerId;
    const status = String(query.status ?? '').trim();
    if (status && status.toLowerCase() !== 'all') {
      if (!PLAN_STATUSES.includes(status)) throw new AppError(`status must be one of: ${PLAN_STATUSES.join(', ')}.`, 400);
      filter.status = status;
    }
  }

  const docs = await populatePlan(GraduationPlan.find(filter).sort({ updatedAt: -1, _id: -1 })).lean();

  let filterOptions;
  if (isCoordinator) {
    const [advisors, requestingAdvisorIds] = await Promise.all([
      User.find({ role: ROLES.ADVISOR }).select('fullName email').sort({ fullName: 1 }).lean(),
      GraduationPlan.distinct('advisor'),
    ]);
    const map = new Map(advisors.map((a) => [String(a._id), { id: String(a._id), fullName: a.fullName ?? '', email: a.email ?? '' }]));
    const missing = requestingAdvisorIds.map(String).filter((id) => !map.has(id));
    if (missing.length) {
      const extras = await User.find({ _id: { $in: missing } }).select('fullName email').lean();
      extras.forEach((a) => map.set(String(a._id), { id: String(a._id), fullName: a.fullName ?? '', email: a.email ?? '' }));
    }
    filterOptions = {
      advisors: [...map.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)),
      statuses: PLAN_STATUSES.filter((s) => s !== DRAFT),
    };
  } else {
    filterOptions = { statuses: [...PLAN_STATUSES] };
  }

  return { plans: docs.map((doc) => presentPlan(doc)), total: docs.length, filterOptions };
}

export async function getPlan(viewer, planId) {
  if (!OBJECT_ID.test(String(planId ?? ''))) throw new AppError('Invalid graduation plan ID.', 400);
  const viewerId = String(viewer?._id ?? viewer?.id ?? '');
  const doc = await populatePlan(GraduationPlan.findById(planId)).lean();
  if (!doc) throw new AppError('Graduation plan not found.', 404);

  const isCreator = String(doc.advisor?._id ?? doc.advisor) === viewerId;
  const isVisibleToCoordinator = viewer?.role === ROLES.COORDINATOR && doc.status !== DRAFT;
  if (!isCreator && !isVisibleToCoordinator) {
    // Req 106: a private draft is not even revealed to exist for other viewers.
    throw new AppError('Graduation plan not found.', 404);
  }
  return { plan: presentPlan(doc, { detailed: true }) };
}

export { findAdvisingStudent, approvedExamsFor };
