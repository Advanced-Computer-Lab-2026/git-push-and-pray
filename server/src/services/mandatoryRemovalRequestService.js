import '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import RemovalRequest from '../models/RemovalRequest.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { ROLES } from '../constants/roles.js';
import {
  DEFERRAL_HOURS_THRESHOLD,
  MAKEUP_TYPES,
  REASON_MAX_LENGTH,
  REMOVAL_CATEGORIES,
  RESTRICTED_SUBJECT_PAIRS,
  subjectOfCode,
} from '../constants/removalRequest.js';
import { AppError } from '../utils/AppError.js';
import { loadCompletedResults } from '../utils/transcript.js';
import { getMandatoryCourseCandidates } from './view_advisor_failed_unattended_courses_service.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Accepts the profile id, the user id, or the GUC student id (like the Req 61 page).
async function findAdvisingStudent(id) {
  const key = String(id ?? '').trim();
  const filter = OBJECT_ID.test(key)
    ? { $or: [{ _id: key }, { user: key }] }
    : /^\d{2}-\d{4,5}$/.test(key)
      ? { studentId: key }
      : null;
  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);
  const profile = await StudentProfile.findOne(filter).populate('user', 'role').lean();
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) throw new AppError('Advising student not found.', 404);
  return profile;
}

const present = (request) => ({
  id: String(request._id),
  studentId: String(request.student),
  courseId: String(request.course),
  advisorId: String(request.advisor),
  category: request.category,
  makeupType: request.makeupType ?? null,
  reason: request.reason,
  status: request.status,
  createdAt: request.createdAt,
});

function validateBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError('Request body must be a JSON object.', 400);
  const { courseId, category, makeupType, reason } = body;
  if (typeof courseId !== 'string' || !OBJECT_ID.test(courseId)) throw new AppError('A valid courseId is required.', 400);
  if (!Object.values(REMOVAL_CATEGORIES).includes(category)) {
    throw new AppError(`category must be one of: ${Object.values(REMOVAL_CATEGORIES).join(', ')}.`, 400);
  }
  if (category === REMOVAL_CATEGORIES.MAKEUP && !MAKEUP_TYPES.includes(makeupType)) {
    throw new AppError(`makeupType must be one of: ${MAKEUP_TYPES.join(', ')}.`, 400);
  }
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!text) throw new AppError('A reason is required.', 400);
  if (text.length > REASON_MAX_LENGTH) throw new AppError(`The reason must be at most ${REASON_MAX_LENGTH} characters.`, 400);
  return {
    courseId,
    category,
    makeupType: category === REMOVAL_CATEGORIES.MAKEUP ? makeupType : undefined,
    reason: text,
  };
}

// Codes of the other courses the student takes this term: draft schedule offerings and the student-facing copy.
async function currentTermCourseCodes(profile) {
  const codes = new Set();
  const schedule = await Schedule.findOne({ student: profile._id }).sort({ updatedAt: -1 }).lean();
  if (schedule?.entries?.length) {
    const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
      .populate('course', 'code')
      .lean();
    offerings.forEach((offering) => offering.course?.code && codes.add(offering.course.code));
  }
  const copy = await StudentSchedule.findOne({ studentProfile: profile._id }).sort({ updatedAt: -1 }).lean();
  (copy?.courses || []).forEach((course) => course.courseCode && codes.add(course.courseCode));
  return [...codes];
}

// Eligibility from stored data. Returns when allowed; throws 422 with the reason when not.
async function assertEligible({ profile, candidate, candidates, category, makeupType }) {
  if (category === REMOVAL_CATEGORIES.MAKEUP) {
    if (makeupType === 'first-makeup') return; // always allowed
    const failed = candidates.filter((course) => (course.mandatoryReasons || []).includes('failed')).length;
    if (failed < 1 || failed > 2) {
      throw new AppError(`Second-makeup eligibility requires one or two failed courses; the student has ${failed}.`, 422);
    }
    return;
  }

  const results = await loadCompletedResults(String(profile.user._id));
  const passed = new Map();
  results
    .filter((result) => result.passed)
    .forEach((result) => passed.set(String(result.course._id), Number(result.course.creditHours) || 0));
  const hours = [...passed.values()].reduce((sum, value) => sum + value, 0);
  if (hours > DEFERRAL_HOURS_THRESHOLD) return;

  const subject = subjectOfCode(candidate.code);
  if (subject) {
    const others = (await currentTermCourseCodes(profile)).filter((code) => code !== candidate.code);
    const restricted = others.some((code) => {
      const other = subjectOfCode(code);
      return other && other !== subject && RESTRICTED_SUBJECT_PAIRS.some((pair) => pair.includes(subject) && pair.includes(other));
    });
    if (restricted) return;
  }
  throw new AppError(
    `Deferral is only allowed when the student completed more than ${DEFERRAL_HOURS_THRESHOLD} hours (completed: ${hours}) or would take a restricted CS/Math/Physics pair in the same term (none found).`,
    422,
  );
}

export async function createRemovalRequest(advisorId, studentId, body) {
  if (!OBJECT_ID.test(String(advisorId ?? ''))) throw new AppError('Authentication is required.', 401);
  const input = validateBody(body);
  const profile = await findAdvisingStudent(studentId);

  const { mandatoryCourseCandidates } = await getMandatoryCourseCandidates(String(profile._id));
  const candidate = mandatoryCourseCandidates.find((course) => String(course._id) === input.courseId);
  if (!candidate) throw new AppError('That course is not currently mandatory for this student.', 409);

  if (await RemovalRequest.exists({ student: profile._id, course: candidate._id, status: 'Pending' })) {
    throw new AppError('A pending removal request already exists for this student and course.', 409);
  }

  await assertEligible({ profile, candidate, candidates: mandatoryCourseCandidates, ...input });

  try {
    const created = await RemovalRequest.create({
      student: profile._id,
      course: candidate._id,
      advisor: advisorId,
      category: input.category,
      makeupType: input.makeupType,
      reason: input.reason,
    });
    return present(created.toObject());
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('A pending removal request already exists for this student and course.', 409);
    }
    throw error;
  }
}

// The student's removal requests, so the UI can show which courses are Pending.
export async function listRemovalRequests(studentId) {
  const profile = await findAdvisingStudent(studentId);
  const requests = await RemovalRequest.find({ student: profile._id }).sort({ createdAt: -1 }).lean();
  return { requests: requests.map(present) };
}
