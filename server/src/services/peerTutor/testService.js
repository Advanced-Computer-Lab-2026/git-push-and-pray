import { createHash } from 'node:crypto';
import Course from '../../models/Course.js';
import { AnalysisReport, Attempt, Material, Pairing, PracticeTest } from '../../models/peerTutor/index.js';
import { AppError } from '../../utils/AppError.js';
import { analyseAttempt, generateQuestions, ruleReport } from './aiService.js';
import { validateQuestions } from './aiSchemas.js';
import { rewardImprovement } from './rewardService.js';
import { pageResult } from './validation.js';

const STUDENT_TEST_FIELDS = 'course status questions.q questions.options questions.topic createdAt';

export const materialHash = (courseId, text, topics) =>
  createHash('sha256').update(JSON.stringify([String(courseId), text.trim(), [...topics].sort()])).digest('hex');

export async function createMaterial(advisorId, { courseId, title, text, topics }) {
  if (!(await Course.exists({ _id: courseId }))) throw new AppError('Course not found.', 404);
  const material = await Material.create({
    course: courseId, advisor: advisorId, title, text, topics, hash: materialHash(courseId, text, topics),
  });
  const summary = material.toObject();
  delete summary.text;
  return summary;
}

export async function listMaterials(courseId, page) {
  const filter = courseId ? { course: courseId } : {};
  const [items, total] = await Promise.all([
    Material.find(filter).select('course title topics createdAt').populate('course', 'code name')
      .sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
    Material.countDocuments(filter),
  ]);
  return pageResult(items, total, page);
}

async function runGeneration(testId, material) {
  try {
    const { questions, source, notes } = await generateQuestions(material.text, material.topics);
    await PracticeTest.updateOne({ _id: testId }, { $set: { questions, source, notes, status: 'draft', error: null } });
  } catch (error) {
    const reason = error.code === 'LLM_BUSY' || error.status || error.name === 'TimeoutError' || /fetch failed/i.test(error.message)
      ? 'The AI service could not be reached.'
      : error.message;
    await PracticeTest.updateOne({ _id: testId }, { $set: { status: 'failed', error: `${reason} Try generating again in a minute.` } });
  }
}

// A job still "generating" after this long was cut off (e.g. by a server restart) and is retried.
const STALE_JOB_MS = 15 * 60_000;

/**
 * Starts async test generation and returns a job id (the test id) to poll.
 * Cached by material hash: identical material never triggers a second LLM generation.
 * Built-in sample tests are not treated as cached results, so the LLM writes a real one.
 */
export async function startGeneration(materialId) {
  const material = await Material.findById(materialId).select('course text topics hash').lean();
  if (!material) throw new AppError('Material not found.', 404);

  await PracticeTest.updateMany(
    { materialHash: material.hash, status: 'generating', createdAt: { $lt: new Date(Date.now() - STALE_JOB_MS) } },
    { $set: { status: 'failed', error: 'Generation was interrupted.' } },
  );
  const cached = await PracticeTest.findOne({ materialHash: material.hash, status: { $ne: 'failed' }, source: { $ne: 'fixture' } })
    .select('status').sort({ createdAt: -1 }).lean();
  if (cached) return { jobId: cached._id, status: cached.status, cached: true };

  const test = await PracticeTest.create({ material: material._id, course: material.course, materialHash: material.hash });
  setImmediate(() => { runGeneration(test._id, material); });
  return { jobId: test._id, status: test.status, cached: false };
}

const stripAnswers = (test) => ({ ...test, questions: test.questions.map(({ q, options, topic }) => ({ q, options, topic })) });

/** Advisors see everything (incl. drafts and answers); students only approved tests, without answers. */
export async function getTest(testId, { isAdvisor }) {
  const test = isAdvisor
    ? await PracticeTest.findById(testId).select('-__v').populate('course', 'code name').lean()
    : await PracticeTest.findOne({ _id: testId, status: 'approved' }).select(STUDENT_TEST_FIELDS).populate('course', 'code name').lean();
  if (!test) throw new AppError('Practice test not found.', 404);
  return isAdvisor ? test : stripAnswers(test);
}

export async function listTests({ courseId, isAdvisor }, page) {
  // Jobs cut off by a restart would otherwise show "AI is writing…" forever; mark them retryable.
  if (isAdvisor) {
    await PracticeTest.updateMany(
      { status: 'generating', createdAt: { $lt: new Date(Date.now() - STALE_JOB_MS) } },
      { $set: { status: 'failed', error: 'Generation was interrupted. Try generating again.' } },
    );
  }
  const filter = { ...(courseId && { course: courseId }), ...(!isAdvisor && { status: 'approved' }) };
  const [items, total] = await Promise.all([
    PracticeTest.find(filter).select('course material status source createdAt').populate('course', 'code name')
      .populate('material', 'title').sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
    PracticeTest.countDocuments(filter),
  ]);
  return pageResult(items, total, page);
}

export async function updateTestQuestions(testId, questions) {
  let clean;
  try {
    clean = validateQuestions(questions, { min: 1 });
  } catch (error) {
    throw new AppError(error.message, 400);
  }
  const test = await PracticeTest.findOneAndUpdate(
    { _id: testId, status: 'draft' },
    { $set: { questions: clean, source: 'manual' } },
    { new: true, projection: { __v: 0 } },
  ).lean();
  if (!test) throw new AppError('Only draft tests can be edited.', 409);
  return test;
}

export async function approveTest(testId) {
  const test = await PracticeTest.findOneAndUpdate(
    { _id: testId, status: 'draft', 'questions.0': { $exists: true } },
    { $set: { status: 'approved' } },
    { new: true, projection: { status: 1 } },
  ).lean();
  if (!test) throw new AppError('Only draft tests with questions can be approved.', 409);
  return test;
}

export function scoreAnswers(questions, answers) {
  const totals = {};
  let correct = 0;
  questions.forEach((question, index) => {
    const entry = (totals[question.topic] ||= { right: 0, count: 0 });
    entry.count += 1;
    if (answers[index] === question.answer) {
      entry.right += 1;
      correct += 1;
    }
  });
  const topicScores = Object.fromEntries(Object.entries(totals).map(([t, v]) => [t, Math.round((v.right / v.count) * 100)]));
  return { score: questions.length ? Math.round((correct / questions.length) * 100) : 0, topicScores };
}

async function runAnalysis(reportId, test, answers, topicScores) {
  try {
    const analysis = await analyseAttempt({ questions: test.questions, answers, topicScores });
    await AnalysisReport.updateOne({ _id: reportId }, { $set: { ...analysis, status: 'ready' } });
  } catch {
    await AnalysisReport.updateOne({ _id: reportId }, { $set: { ...ruleReport(topicScores), status: 'ready' } });
  }
}

/** Topic-by-topic improvement from the pre-test to the post-test. */
export function topicImprovement(pre, post) {
  const topics = [...new Set([...Object.keys(pre.topicScores || {}), ...Object.keys(post.topicScores || {})])];
  return {
    pre: pre.score,
    post: post.score,
    change: post.score - pre.score,
    topics: topics.map((topic) => {
      const before = pre.topicScores?.[topic] ?? null;
      const after = post.topicScores?.[topic] ?? null;
      return { topic, pre: before, post: after, change: before !== null && after !== null ? after - before : null };
    }),
  };
}

/**
 * Tutee submits a pre- or post-test. The post-test repeats the same approved test (same topics).
 * Returns the attempt and the report job id; a post-test also returns the improvement.
 */
export async function submitAttempt(studentId, testId, { kind, answers, pairingId }) {
  const test = await PracticeTest.findOne({ _id: testId, status: 'approved' }).select('questions course').lean();
  if (!test) throw new AppError('Practice test not found.', 404);
  if (answers.length !== test.questions.length) throw new AppError(`Answer all ${test.questions.length} questions.`, 400);

  let pairing = null;
  if (pairingId) {
    pairing = await Pairing.findOne({ _id: pairingId, tutee: studentId, course: test.course }).select('_id').lean();
    if (!pairing) throw new AppError('Pairing not found for this test.', 404);
  }

  const pre = kind === 'post'
    ? await Attempt.findOne({ student: studentId, test: testId, kind: 'pre' }).select('score topicScores pairing').lean()
    : null;
  if (kind === 'post' && !pre) throw new AppError('Take the pre-test first.', 409);

  const { score, topicScores } = scoreAnswers(test.questions, answers);
  let attempt;
  try {
    attempt = await Attempt.create({
      test: testId, student: studentId, pairing: pairing?._id || pre?.pairing || null, kind, answers, score, topicScores,
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(`You already took the ${kind}-test.`, 409);
    throw error;
  }

  const report = await AnalysisReport.create({ attempt: attempt._id, student: studentId });
  setImmediate(() => { runAnalysis(report._id, test, answers, topicScores); });

  let improvement = null;
  if (pre) {
    improvement = topicImprovement(pre, attempt);
    if (attempt.pairing) await rewardImprovement(attempt.pairing, pre.score, score);
  }
  return { attemptId: attempt._id, reportId: report._id, kind, score, topicScores, improvement };
}

export async function listMyAttempts(studentId, page) {
  const filter = { student: studentId };
  const [items, total] = await Promise.all([
    Attempt.find(filter).select('test kind score topicScores pairing createdAt')
      .populate({ path: 'test', select: 'course', populate: { path: 'course', select: 'code name' } })
      .sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
    Attempt.countDocuments(filter),
  ]);
  return pageResult(items, total, page);
}

/** The report of an attempt: for its student, or for an advisor. Poll until status is 'ready'. */
export async function getReport(attemptId, { studentId, isAdvisor }) {
  const attempt = await Attempt.findOne({ _id: attemptId, ...(!isAdvisor && { student: studentId }) })
    .select('test kind score topicScores student').lean();
  if (!attempt) throw new AppError('Attempt not found.', 404);
  const report = await AnalysisReport.findOne({ attempt: attempt._id }).select('weakTopics summary status source').lean();
  let improvement = null;
  if (attempt.kind === 'post') {
    const pre = await Attempt.findOne({ student: attempt.student, test: attempt.test, kind: 'pre' }).select('score topicScores').lean();
    if (pre) improvement = topicImprovement(pre, attempt);
  }
  return { attempt, report, improvement };
}
