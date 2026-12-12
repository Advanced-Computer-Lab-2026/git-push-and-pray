import { ROLES } from '../constants/roles.js';
import { PAIRING_STATUSES, REWARD_TYPES, TUTOR_PROFILE_STATUSES } from '../models/peerTutor/index.js';
import {
  applyAsTutor,
  checkEligibility,
  decideTutorProfiles,
  getPolicy,
  listMyTutorProfiles,
  listTutorProfiles,
  updatePolicy,
} from '../services/peerTutor/eligibilityService.js';
import {
  decidePairings,
  getPairingForUser,
  listCourseTutors,
  listPairings,
  requestPairing,
  searchTutorCourses,
  setRewardType,
  suggestTimes,
  weakTopicsForPairing,
} from '../services/peerTutor/pairingService.js';
import { programResults } from '../services/peerTutor/rewardService.js';
import { extractPdfText } from '../services/peerTutor/pdfText.js';
import {
  approveTest,
  createMaterial,
  getReport,
  getTest,
  listMaterials,
  listMyAttempts,
  listTests,
  startGeneration,
  submitAttempt,
  updateTestQuestions,
} from '../services/peerTutor/testService.js';
import { confirmSession, listMessages, listSessions, scheduleSession, sendMessage } from '../services/peerTutor/sessionService.js';
import {
  pageParams,
  requireDate,
  requireEnum,
  requireNumber,
  requireObjectId,
  requireObjectIds,
  requireText,
  userIdOf,
} from '../services/peerTutor/validation.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

// Wraps a handler so thrown errors reach the shared error middleware.
const handle = (fn) => async (req, res, next) => {
  try {
    const result = await fn(req, res);
    return success(res, result.data, result.message, result.status);
  } catch (error) {
    return next(error);
  }
};
const ok = (data, message = 'OK', status = 200) => ({ data, message, status });
const optionalEnum = (value, allowed, field) => (value ? requireEnum(value, allowed, field) : undefined);

// ---- Policy (admin) ----
export const readPolicy = handle(async () => ok(await getPolicy()));

export const savePolicy = handle(async (req) => {
  const body = req.body || {};
  const input = {};
  for (const [field, limits] of Object.entries({
    minGPA: { min: 0.7, max: 5 },
    minCourseGrade: { min: 0.7, max: 5 },
    hourlyReward: { min: 0, max: 100000 },
    improvementBonus: { min: 0, max: 100000 },
    weeklyHoursCap: { min: 0, max: 40 },
    termBudget: { min: 0, max: 10000000 },
  })) {
    if (body[field] !== undefined) input[field] = requireNumber(body[field], field, limits);
  }
  if (body.termLabel !== undefined) input.termLabel = requireText(body.termLabel, 'termLabel', { max: 40 });
  if (Object.keys(input).length === 0) throw new AppError('Provide at least one policy field.', 400);
  return ok(await updatePolicy(input), 'Policy saved.');
});

export const readResults = handle(async () => ok(await programResults()));

// ---- Tutor profiles ----
export const readEligibility = handle(async (req) =>
  ok(await checkEligibility(userIdOf(req.user), requireObjectId(req.query.courseId, 'courseId'))));

export const applyTutor = handle(async (req) =>
  ok(await applyAsTutor(userIdOf(req.user), requireObjectId(req.body?.courseId, 'courseId')), 'Application submitted.', 201));

export const readMyTutorProfiles = handle(async (req) => ok(await listMyTutorProfiles(userIdOf(req.user), pageParams(req.query))));

export const readTutorProfiles = handle(async (req) => ok(await listTutorProfiles({
  status: optionalEnum(req.query.status, TUTOR_PROFILE_STATUSES, 'status'),
  courseId: req.query.courseId ? requireObjectId(req.query.courseId, 'courseId') : undefined,
}, pageParams(req.query))));

export const decideTutors = handle(async (req) => ok(await decideTutorProfiles(
  requireObjectIds(req.body?.ids, 'ids'),
  requireEnum(req.body?.decision, ['approved', 'rejected'], 'decision'),
  userIdOf(req.user),
)));

// ---- Find a tutor / pairings ----
export const readTutorCourses = handle(async (req) =>
  ok(await searchTutorCourses(String(req.query.q || '').trim().slice(0, 60), pageParams(req.query), { all: req.query.all === '1' })));

export const readCourseTutors = handle(async (req) =>
  ok(await listCourseTutors(requireObjectId(req.params.courseId, 'courseId'), userIdOf(req.user), pageParams(req.query))));

export const createPairing = handle(async (req) => ok(await requestPairing(
  userIdOf(req.user),
  requireObjectId(req.body?.tutorId, 'tutorId'),
  requireObjectId(req.body?.courseId, 'courseId'),
), 'Pairing requested. Your advisor will review it.', 201));

export const readPairings = handle(async (req) => ok(await listPairings(
  req.user,
  { status: optionalEnum(req.query.status, PAIRING_STATUSES, 'status') },
  pageParams(req.query),
)));

export const readPairing = handle(async (req) => {
  const pairing = await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user);
  const isTutor = String(pairing.tutor) === userIdOf(req.user);
  // Tutors see weak topics only; scores are never included here.
  return ok({ ...pairing, weakTopics: isTutor || req.user.role === ROLES.ADVISOR ? await weakTopicsForPairing(pairing) : undefined });
});

export const decidePairing = handle(async (req) => ok(await decidePairings(
  requireObjectIds(req.body?.ids, 'ids'),
  {
    decision: requireEnum(req.body?.decision, ['approved', 'rejected'], 'decision'),
    rewardType: optionalEnum(req.body?.rewardType, REWARD_TYPES, 'rewardType'),
  },
  req.user,
)));

export const updateRewardType = handle(async (req) => ok(await setRewardType(
  requireObjectId(req.params.id, 'id'),
  requireEnum(req.body?.rewardType, REWARD_TYPES, 'rewardType'),
  req.user,
)));

export const readSuggestedTimes = handle(async (req) =>
  ok(await suggestTimes(await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user))));

// ---- Sessions and messages ----
export const createSession = handle(async (req) => {
  const pairing = await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user);
  return ok(await scheduleSession(pairing, req.user, {
    start: requireDate(req.body?.start, 'start'),
    end: requireDate(req.body?.end, 'end'),
  }), 'Session scheduled.', 201);
});

export const readSessions = handle(async (req) =>
  ok(await listSessions(await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user), pageParams(req.query))));

export const confirmTutorSession = handle(async (req) => {
  const rating = req.body?.rating === undefined ? undefined : requireNumber(req.body.rating, 'rating', { min: 1, max: 5 });
  return ok(await confirmSession(requireObjectId(req.params.sessionId, 'sessionId'), req.user, { rating }), 'Session confirmed.');
});

export const readMessages = handle(async (req) =>
  ok(await listMessages(await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user), pageParams(req.query, 30))));

export const postMessage = handle(async (req) => {
  const pairing = await getPairingForUser(requireObjectId(req.params.id, 'id'), req.user);
  return ok(await sendMessage(pairing, req.user, requireText(req.body?.text, 'text')), 'Message sent.', 201);
});

// ---- Material, AI practice tests, attempts and reports ----
const isAdvisor = (user) => user.role === ROLES.ADVISOR;

function parseTopics(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const topics = [...new Set(list.map((t) => String(t).trim()).filter(Boolean))];
  if (topics.length === 0 || topics.length > 20 || topics.some((t) => t.length > 80)) {
    throw new AppError('topics must list 1 to 20 topics (up to 80 characters each).', 400);
  }
  return topics;
}

function materialInput(body, text) {
  return {
    courseId: requireObjectId(body?.courseId, 'courseId'),
    title: requireText(body?.title, 'title', { max: 160 }),
    text: requireText(text, 'text', { min: 50, max: 60000 }),
    topics: parseTopics(body?.topics),
  };
}

export const uploadMaterial = handle(async (req) =>
  ok(await createMaterial(userIdOf(req.user), materialInput(req.body, req.body?.text)), 'Material uploaded.', 201));

export const uploadMaterialPdf = handle(async (req) => {
  if (!req.file) throw new AppError('Attach a PDF file.', 400);
  let text;
  try {
    text = extractPdfText(req.file.buffer);
  } catch (error) {
    throw new AppError(error.message, 400);
  }
  if (text.length < 50) throw new AppError('Could not read enough text from this PDF. Paste the text instead.', 422);
  return ok(await createMaterial(userIdOf(req.user), materialInput(req.body, text)), 'Material uploaded.', 201);
});

export const readMaterials = handle(async (req) => ok(await listMaterials(
  req.query.courseId ? requireObjectId(req.query.courseId, 'courseId') : null,
  pageParams(req.query),
)));

export const generateTest = handle(async (req) =>
  ok(await startGeneration(requireObjectId(req.params.id, 'id')), 'Generation started.', 202));

export const readTests = handle(async (req) => ok(await listTests({
  courseId: req.query.courseId ? requireObjectId(req.query.courseId, 'courseId') : null,
  isAdvisor: isAdvisor(req.user),
}, pageParams(req.query))));

export const readTest = handle(async (req) =>
  ok(await getTest(requireObjectId(req.params.id, 'id'), { isAdvisor: isAdvisor(req.user) })));

export const editTest = handle(async (req) =>
  ok(await updateTestQuestions(requireObjectId(req.params.id, 'id'), req.body?.questions), 'Test saved.'));

export const approveDraftTest = handle(async (req) =>
  ok(await approveTest(requireObjectId(req.params.id, 'id')), 'Test approved.'));

export const createAttempt = handle(async (req) => {
  const answers = req.body?.answers;
  if (!Array.isArray(answers) || answers.length > 100 || !answers.every((a) => Number.isInteger(a) && a >= -1 && a < 10)) {
    throw new AppError('answers must be a list of option indexes (-1 for unanswered).', 400);
  }
  return ok(await submitAttempt(userIdOf(req.user), requireObjectId(req.params.id, 'id'), {
    kind: requireEnum(req.body?.kind, ['pre', 'post'], 'kind'),
    answers,
    pairingId: req.body?.pairingId ? requireObjectId(req.body.pairingId, 'pairingId') : null,
  }), 'Answers submitted.', 201);
});

export const readMyAttempts = handle(async (req) => ok(await listMyAttempts(userIdOf(req.user), pageParams(req.query))));

export const readReport = handle(async (req) => ok(await getReport(requireObjectId(req.params.id, 'id'), {
  studentId: userIdOf(req.user),
  isAdvisor: isAdvisor(req.user),
})));
