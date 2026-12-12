import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import Wallet from '../src/models/Wallet.js';
import * as peerTutorModels from '../src/models/peerTutor/index.js';
import { CourseAssistant, PracticeTest, TutorPolicy, TutorProfile } from '../src/models/peerTutor/index.js';
import { setLlmTransport, setLocalLlmTransport } from '../src/services/llm/jsonLlm.js';
import { weekStart } from '../src/services/peerTutor/rewardService.js';

// Peer Tutor Program: eligibility, pairing, session confirmation, reward cap, role checks.
const oid = () => new mongoose.Types.ObjectId();
const as = (user) => ({ Authorization: `Bearer ${createMockToken({
  _id: String(user._id), id: String(user._id), role: user.role, accountStatus: 'active', advisingStatus: 'active',
})}` });
const HOUR = 3_600_000;
const db = {};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  // Build the peer-tutor indexes (e.g. the duplicate-pairing guard) before the tests run.
  await Promise.all(Object.values(peerTutorModels).filter((value) => value?.syncIndexes).map((model) => model.syncIndexes()));

  const term = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Winter', status: 'Completed' });
  db.course = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter'], prerequisites: [],
  });
  const make = (key, role, extra = {}) => ({ _id: oid(), fullName: key, email: `${key}@student.guc.edu.eg`, role, accountStatus: 'active', passwordHash: 'x', ...extra });
  [db.advisor, db.admin, db.tutor, db.tutee, db.grader, db.weak, db.outsider] = await User.insertMany([
    make('pt-advisor', 'advisor', { email: 'pt-advisor@guc.edu.eg', advisingStatus: 'active' }),
    make('pt-admin', 'administrator', { email: 'pt-admin@guc.edu.eg' }),
    make('pt-tutor', 'advising-student'),
    make('pt-tutee', 'advising-student'),
    make('pt-grader', 'advising-student'),
    make('pt-weak', 'advising-student'),
    make('pt-outsider', 'advising-student'),
  ]);
  const students = [[db.tutor, 1.3, 'A'], [db.tutee, 3.3, 'D'], [db.grader, 1.0, 'A+'], [db.weak, 3.0, 'C'], [db.outsider, 2.0, 'B']];
  await StudentProfile.insertMany(students.map(([user, gpa], i) => ({
    user: user._id, studentId: `58-9${i}001`, studentType: 'Advising Student', major: 'CS', faculty: 'MET',
    currentSemester: 5, gpa, academicStanding: 'Good Standing', advisor: db.advisor._id,
  })));
  await Enrollment.insertMany(students.map(([user, , grade]) => ({
    student: user._id, course: db.course._id, term: term._id, groupNumber: 1, status: 'completed', grade,
  })));
  await TutorPolicy.create({ key: 'default', minGPA: 2.0, minCourseGrade: 1.7, hourlyReward: 100, improvementBonus: 200, weeklyHoursCap: 3, termBudget: 10000, termLabel: 'test-term' });
  // The grader is approved as a tutor but is also a grader in the course.
  await TutorProfile.create({ student: db.grader._id, course: db.course._id, status: 'approved' });
  await CourseAssistant.create({ student: db.grader._id, course: db.course._id, role: 'grader' });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('eligibility: a strong student can apply and the advisor batch-approves; a weak student is rejected with reasons', async () => {
  const weak = await request(app).post('/api/peer-tutor/tutor-profiles').set(as(db.weak)).send({ courseId: String(db.course._id) });
  assert.equal(weak.status, 422);
  assert.ok(weak.body.data.reasons.length >= 2, 'GPA and course grade reasons are reported');

  const applied = await request(app).post('/api/peer-tutor/tutor-profiles').set(as(db.tutor)).send({ courseId: String(db.course._id) });
  assert.equal(applied.status, 201);
  assert.equal(applied.body.data.status, 'pending');

  const decided = await request(app).post('/api/peer-tutor/tutor-profiles/decision').set(as(db.advisor))
    .send({ ids: [applied.body.data._id], decision: 'approved' });
  assert.equal(decided.status, 200);
  assert.equal(decided.body.data.updated, 1);
});

test('pairing: tutee requests a tutor, duplicates are rejected and graders are blocked', async () => {
  const available = await request(app).get(`/api/peer-tutor/courses/${db.course._id}/tutors`).set(as(db.tutee));
  assert.equal(available.status, 200);
  assert.deepEqual(available.body.data.items.map((entry) => entry.tutor._id), [String(db.tutor._id)]);
  const body = { tutorId: String(db.tutor._id), courseId: String(db.course._id) };
  const created = await request(app).post('/api/peer-tutor/pairings').set(as(db.tutee)).send(body);
  assert.equal(created.status, 201);
  db.pairingId = created.body.data._id;

  const duplicate = await request(app).post('/api/peer-tutor/pairings').set(as(db.tutee)).send(body);
  assert.equal(duplicate.status, 409);

  const grader = await request(app).post('/api/peer-tutor/pairings').set(as(db.tutee))
    .send({ tutorId: String(db.grader._id), courseId: String(db.course._id) });
  assert.equal(grader.status, 422);

  const approved = await request(app).post('/api/peer-tutor/pairings/decision').set(as(db.advisor))
    .send({ ids: [db.pairingId], decision: 'approved', rewardType: 'wallet' });
  assert.equal(approved.body.data.updated, 1);
});

test('session confirmation: the tutor is paid only after both students confirm', async () => {
  const start = new Date(Date.now() - 3 * HOUR);
  db.firstStart = start;
  const session = await request(app).post(`/api/peer-tutor/pairings/${db.pairingId}/sessions`).set(as(db.tutee))
    .send({ start: start.toISOString(), end: new Date(start.getTime() + 2 * HOUR).toISOString() });
  assert.equal(session.status, 201);
  const sessionId = session.body.data._id;

  const first = await request(app).post(`/api/peer-tutor/sessions/${sessionId}/confirm`).set(as(db.tutor)).send({});
  assert.equal(first.status, 200);
  assert.equal(first.body.data.reward, null);

  const second = await request(app).post(`/api/peer-tutor/sessions/${sessionId}/confirm`).set(as(db.tutee)).send({ rating: 5 });
  assert.equal(second.status, 200);
  assert.equal(second.body.data.reward.amount, 200);
  assert.equal(second.body.data.reward.status, 'paid');

  const wallet = await Wallet.findOne({ student: db.tutor._id }).lean();
  assert.equal(wallet.balance, 200);
});

test('reward cap: paid hours per pair per week stop at the weekly cap', async () => {
  // 2 h already paid this week; the cap is 3 h, so a new 2 h session pays only 1 h.
  const start = new Date(Date.now() - 1.5 * HOUR - 2 * HOUR);
  const session = await request(app).post(`/api/peer-tutor/pairings/${db.pairingId}/sessions`).set(as(db.tutor))
    .send({ start: start.toISOString(), end: new Date(start.getTime() + 2 * HOUR).toISOString() });
  const sessionId = session.body.data._id;
  await request(app).post(`/api/peer-tutor/sessions/${sessionId}/confirm`).set(as(db.tutor)).send({});
  const paid = await request(app).post(`/api/peer-tutor/sessions/${sessionId}/confirm`).set(as(db.tutee)).send({});

  // Sessions on both sides of a week boundary do not share the cap (only possible right after Saturday 00:00 UTC).
  const sameWeek = weekStart(start).getTime() === weekStart(db.firstStart).getTime();
  if (sameWeek) {
    assert.equal(paid.body.data.reward.hours, 1);
    assert.equal(paid.body.data.reward.amount, 100);
    assert.equal(paid.body.data.reward.reason, 'weekly hours cap reached');
  }
});

test('role checks: students cannot approve, outsiders cannot see pairings, advisors cannot set policy, drafts stay hidden', async () => {
  const studentDecides = await request(app).post('/api/peer-tutor/pairings/decision').set(as(db.tutee))
    .send({ ids: [db.pairingId], decision: 'approved' });
  assert.equal(studentDecides.status, 403);

  const outsider = await request(app).get(`/api/peer-tutor/pairings/${db.pairingId}`).set(as(db.outsider));
  assert.equal(outsider.status, 404);

  const advisorPolicy = await request(app).put('/api/peer-tutor/policy').set(as(db.advisor)).send({ hourlyReward: 1 });
  assert.equal(advisorPolicy.status, 403);

  const adminPolicy = await request(app).put('/api/peer-tutor/policy').set(as(db.admin)).send({ hourlyReward: -5 });
  assert.equal(adminPolicy.status, 400);

  const draft = await PracticeTest.create({
    material: oid(), course: db.course._id, materialHash: 'h', status: 'draft',
    questions: [{ q: 'Q?', options: ['a', 'b'], answer: 0, topic: 'Trees' }],
  });
  const hidden = await request(app).get(`/api/peer-tutor/tests/${draft._id}`).set(as(db.tutee));
  assert.equal(hidden.status, 404);

  const tutorView = await request(app).get(`/api/peer-tutor/pairings/${db.pairingId}`).set(as(db.tutor));
  assert.equal(tutorView.status, 200);
  assert.ok(Array.isArray(tutorView.body.data.weakTopics));
  assert.equal(tutorView.body.data.preScore, undefined, 'tutors never receive grades');
});

test('material to practice test: the AI writes the draft, and an unreachable AI fails the job instead of using samples', async () => {
  const poll = async (id) => {
    for (let i = 0; i < 50; i += 1) {
      const res = await request(app).get(`/api/peer-tutor/tests/${id}`).set(as(db.advisor));
      if (res.body.data.status !== 'generating') return res.body.data;
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
    throw new Error('generation did not finish');
  };
  const upload = (text) => request(app).post('/api/peer-tutor/materials').set(as(db.advisor))
    .send({ courseId: String(db.course._id), title: 'Heaps notes', topics: 'Heaps', text });

  setLocalLlmTransport(async () => { throw new Error('not running'); });
  setLlmTransport(async (system, user) => {
    const { questions } = JSON.parse(user);
    return system.includes('writing a multiple-choice')
      ? { questions: ['root', 'insert', 'array'].map((w) => ({ q: `Heap ${w}?`, options: [`${w} right`, 'b', 'c', 'd'], answer: 0, topic: 'Heaps' })) }
      : { answers: questions.map((q) => q.options.findIndex((o) => o.endsWith('right'))) };
  });
  try {
    const material = await upload('A min-heap keeps the smallest key at the root; insert and remove-min take O(log n).');
    assert.equal(material.status, 201);
    const job = await request(app).post(`/api/peer-tutor/materials/${material.body.data._id}/generate`).set(as(db.advisor));
    const draft = await poll(job.body.data.jobId);
    assert.equal(draft.status, 'draft');
    assert.equal(draft.source, 'llm');
    assert.deepEqual(draft.questions.map((q) => q.q).sort(), ['Heap array?', 'Heap insert?', 'Heap root?']);
    assert.ok(draft.questions.every((q) => q.options[q.answer].endsWith('right')));

    setLlmTransport(async () => { throw Object.assign(new Error('LLM returned HTTP 401: bad key'), { status: 401 }); });
    const other = await upload('A max-heap keeps the largest key at the root; it is stored in an array by levels.');
    const failedJob = await request(app).post(`/api/peer-tutor/materials/${other.body.data._id}/generate`).set(as(db.advisor));
    const failed = await poll(failedJob.body.data.jobId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.questions.length, 0);
    assert.match(failed.error, /could not be reached.*Try generating again/);
  } finally {
    setLlmTransport();
    setLocalLlmTransport();
  }
});

test('a tutor only sees unpaired pre-test topics from the pairing course', async () => {
  for (const [course, topic] of [[db.course._id, 'Trees'], [oid(), 'Unrelated topic']]) {
    const practice = await PracticeTest.create({ course, material: oid(), materialHash: String(course), status: 'approved' });
    const attempt = await peerTutorModels.Attempt.create({ test: practice._id, student: db.tutee._id, kind: 'pre', score: 50 });
    await peerTutorModels.AnalysisReport.create({ attempt: attempt._id, student: db.tutee._id, weakTopics: [topic] });
  }
  const res = await request(app).get(`/api/peer-tutor/pairings/${db.pairingId}`).set(as(db.tutor));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.weakTopics, ['Trees']);
});

test('normal students: apply, get approved, pair without an advisor, see only their own pairings, and are paid to their wallet', async () => {
  const term = await AcademicTerm.findOne().lean();
  const make = (key) => ({ _id: oid(), fullName: key, email: `${key}@student.guc.edu.eg`, role: 'normal-student', accountStatus: 'active', passwordHash: 'x' });
  const [normalTutor, normalTutee] = await User.insertMany([make('pt-normal-tutor'), make('pt-normal-tutee')]);
  await StudentProfile.insertMany([[normalTutor, 1.2], [normalTutee, 3.1]].map(([user, gpa], i) => ({
    user: user._id, studentId: `58-8${i}001`, studentType: 'Normal Student', major: 'CS', faculty: 'MET', currentSemester: 5, gpa,
  })));
  await Enrollment.create({ student: normalTutor._id, course: db.course._id, term: term._id, groupNumber: 1, status: 'completed', grade: 'A' });

  assert.equal((await request(app).get(`/api/peer-tutor/eligibility?courseId=${db.course._id}`).set(as(normalTutor))).status, 200);
  const applied = await request(app).post('/api/peer-tutor/tutor-profiles').set(as(normalTutor)).send({ courseId: String(db.course._id) });
  assert.equal(applied.status, 201);
  await request(app).post('/api/peer-tutor/tutor-profiles/decision').set(as(db.advisor)).send({ ids: [applied.body.data._id], decision: 'approved' });

  const created = await request(app).post('/api/peer-tutor/pairings').set(as(normalTutee))
    .send({ tutorId: String(normalTutor._id), courseId: String(db.course._id) });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.advisor, null, 'normal students have no advisor; any advisor can review');

  // A normal student sees only their own pairing, never everyone's.
  const mine = await request(app).get('/api/peer-tutor/pairings').set(as(normalTutee));
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.data.items.map((p) => p._id), [created.body.data._id]);
  assert.equal((await request(app).get(`/api/peer-tutor/pairings/${db.pairingId}`).set(as(normalTutee))).status, 404);

  // Extra-hours vouchers do not apply to normal students.
  const voucher = await request(app).post('/api/peer-tutor/pairings/decision').set(as(db.advisor))
    .send({ ids: [created.body.data._id], decision: 'approved', rewardType: 'extraHoursVoucher' });
  assert.equal(voucher.status, 422);
  const approved = await request(app).post('/api/peer-tutor/pairings/decision').set(as(db.advisor))
    .send({ ids: [created.body.data._id], decision: 'approved', rewardType: 'wallet' });
  assert.equal(approved.body.data.updated, 1);

  const wallet = await request(app).get('/api/advisor-wallet').set(as(normalTutor));
  assert.equal(wallet.status, 200);
});
