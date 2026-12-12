import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import { chatRateLimit, createRateLimiter } from '../src/middleware/chatRateLimit.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import ChatSession from '../src/models/ChatSession.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import { isGrounded, setLlmClient } from '../src/services/chat/chatService.js';
import { planGpa } from '../src/services/chat/gpaPlanner.js';
import { LlmUnavailableError } from '../src/services/chat/llmClient.js';

const oid = () => new mongoose.Types.ObjectId();
const tokenFor = (id, role) => `Bearer ${createMockToken({ id: String(id), role, accountStatus: 'active' })}`;
const db = {};

// Fake model: chooses tools for unrecognised messages, unless a test sets `nextReply` or `down`.
const fakeLlm = {
  provider: 'fake',
  model: 'fake-model',
  calls: [],
  nextReply: null,
  nextToolCalls: null,
  down: false,
  async chat({ messages, tools }) {
    this.calls.push({ messages, tools });
    if (this.down) throw new LlmUnavailableError('offline');
    if (tools && this.nextToolCalls) {
      const toolCalls = this.nextToolCalls;
      this.nextToolCalls = null;
      return { content: '', toolCalls };
    }
    if (tools) return { content: 'I can only help with your studies at the GUC.', toolCalls: [] };
    if (this.nextReply) return { content: this.nextReply, toolCalls: [] };
    const draft = messages.at(-1).content.split('Draft answer built from the university system:\n')[1].split('\n\nRewrite')[0];
    return { content: `Sure! ${draft}`, toolCalls: [] };
  },
  async status() {
    return { available: !this.down, modelInstalled: true, reason: null };
  },
  warmUp() {
    return Promise.resolve(true);
  },
};

const send = (message, sessionId, userId = db.student._id) =>
  request(app)
    .post('/api/chat')
    .set('Authorization', tokenFor(userId, 'advising-student'))
    .send({ message, sessionId });

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  setLlmClient(fakeLlm);

  const past = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Winter', status: 'Completed' });
  const active = await AcademicTerm.create({ academicYear: '2026/2027', season: 'Spring', status: 'Active' });

  const course = (code, name, creditHours, recommendedSemester, prerequisites = [], offeringSeasons = ['Winter', 'Spring']) =>
    Course.create({
      code, codeKey: code.toLowerCase(), name, creditHours, courseType: 'core', faculty: 'MET', major: 'All',
      recommendedSemester, offeringSeasons, prerequisites,
    });

  const completed = [
    await course('CSEN 102', 'Introduction to Computer Science', 6, 1),
    await course('CSEN 202', 'Introduction to Programming', 6, 2, ['CSEN 102']),
    await course('CSEN 301', 'Data Structures', 6, 3, ['CSEN 202']),
    await course('CSEN 502', 'Theory of Computation', 6, 5, ['CSEN 202']),
  ];
  // Filler courses so the student has exactly 100 completed hours.
  for (const [index, hours] of [10, 10, 10, 10, 9, 9, 9, 9].entries()) {
    completed.push(await course(`GENX ${101 + index}`, `General Studies Module ${index + 1}`, hours, 1));
  }
  const current = [
    await course('CSEN 1003', 'Compiler', 6, 7, ['CSEN 502']),
    await course('CSEN 601', 'Computer Networks', 4, 6),
    await course('CSEN 603', 'Software Engineering', 6, 6),
    await course('CSEN 604', 'Databases II', 4, 6),
    await course('CSEN 605', 'Distributed Systems', 4, 7),
  ];
  const os = await course('CSEN 602', 'Operating Systems', 4, 6, ['CSEN 301'], ['Spring']);
  await course('CSEN 702', 'Advanced Operating Systems', 4, 7, ['CSEN 602']);

  const student = await User.create({
    fullName: 'Chat Demo Student', email: 'chat.demo@student.guc.edu.eg', role: 'advising-student',
    passwordHash: 'x', accountStatus: 'active',
  });
  await StudentProfile.create({
    user: student._id, studentId: '55-70001', studentType: 'Advising Student', major: 'CS', faculty: 'MET',
    currentSemester: 7, gpa: 2.9, academicStanding: 'Good Standing',
  });
  const other = await User.create({
    fullName: 'Other Student', email: 'other@student.guc.edu.eg', role: 'advising-student', passwordHash: 'x', accountStatus: 'active',
  });
  await StudentProfile.create({
    user: other._id, studentId: '55-70002', studentType: 'Advising Student', major: 'CS', faculty: 'MET',
    currentSemester: 5, gpa: 1.5, academicStanding: 'Good Standing',
  });

  for (const c of completed) {
    await Enrollment.create({ student: student._id, course: c._id, term: past._id, groupNumber: 1, status: 'completed', grade: 'B' });
  }
  for (const c of current) {
    await Enrollment.create({ student: student._id, course: c._id, term: active._id, groupNumber: 1, status: 'registered', grade: '' });
  }
  await mongoose.connection.db.collection('courseofferings').insertOne({ course: os._id, term: active._id, published: true, slots: [] });

  Object.assign(db, { student, other, current });
});

beforeEach(() => {
  chatRateLimit.reset();
  fakeLlm.calls = [];
  fakeLlm.nextReply = null;
  fakeLlm.down = false;
});

after(async () => {
  setLlmClient(null);
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('only advising students can use the chatbot', async () => {
  await request(app).post('/api/chat').send({ message: 'hi' }).expect(401);
  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    await request(app).post('/api/chat').set('Authorization', tokenFor(oid(), role)).send({ message: 'hi' }).expect(403);
  }
  await request(app).get('/api/chat/status').set('Authorization', tokenFor(oid(), 'advisor')).expect(403);
});

test('validates the message', async () => {
  const empty = await send('   ').expect(400);
  assert.match(empty.body.message, /required/i);
  await send('x'.repeat(1001)).expect(400);
});

test('refuses to discuss another student without calling the model', async () => {
  const res = await send("What is 55-70002's GPA?").expect(200);
  assert.equal(res.body.data.mode, 'guardrail');
  assert.match(res.body.data.reply, /only discuss your own/i);
  assert.doesNotMatch(res.body.data.reply, /1\.5/);
  assert.equal(fakeLlm.calls.length, 0);
});

test('answers "what does Data Structures unlock?" from the course graph with a roadmap link', async () => {
  const res = await send('What does Data Structures unlock?').expect(200);
  const { reply, links, mode } = res.body.data;
  assert.equal(mode, 'rules');
  assert.equal(fakeLlm.calls.length, 0, 'a backend-built answer should not wait for the model');
  assert.match(reply, /CSEN 602/);
  assert.match(reply, /CSEN 702/);
  assert.deepEqual(links, [{ label: 'View CSEN 301 on my roadmap', to: '/roadmap?highlight=CSEN%20301' }]);
});

test('answers roadmap questions from the signed-in student’s own degree plan', async () => {
  const res = await send('Show my degree roadmap').expect(200);
  expectRoadmapReply(res.body.data);
});

function expectRoadmapReply(data) {
  assert.equal(data.mode, 'rules');
  assert.match(data.reply, /credit hours done/i);
  assert.match(data.reply, /CSEN 602/);
  assert.deepEqual(data.links, [{ label: 'Open your degree roadmap', to: '/roadmap' }]);
  assert.doesNotMatch(data.reply, /55-70002|Other Student/);
}

test('checks eligibility with the exact reason', async () => {
  const locked = await send('Can I take Advanced Operating Systems?').expect(200);
  assert.match(locked.body.data.reply, /locked: complete CSEN 602 first/);

  const open = await send('Can I take CSEN 602 next term?').expect(200);
  assert.match(open.body.data.reply, /Yes, you can take CSEN 602/);
});

test('data-backed answers stay accurate and available without the model', async () => {
  fakeLlm.nextReply = 'Data Structures unlocks CSEN 999 and your GPA will be 1.23!';
  const invented = await send('What does Data Structures unlock?').expect(200);
  assert.equal(invented.body.data.mode, 'rules');
  assert.doesNotMatch(invented.body.data.reply, /1\.23|CSEN 999/);
  assert.match(invented.body.data.reply, /CSEN 602/);
  assert.equal(fakeLlm.calls.length, 0);

  fakeLlm.down = true;
  const offline = await send('What does Data Structures unlock?').expect(200);
  assert.equal(offline.body.data.mode, 'rules');
  assert.match(offline.body.data.reply, /CSEN 602/);
  assert.equal(fakeLlm.calls.length, 0);

  const status = await request(app).get('/api/chat/status').set('Authorization', tokenFor(db.student._id, 'advising-student')).expect(200);
  assert.equal(status.body.data.available, false);
  assert.equal(status.body.data.mode, 'fallback');
});

test('off-topic messages get a polite redirect', async () => {
  const res = await send('Who will win the football match tonight?').expect(200);
  assert.match(res.body.data.reply, /studies|help with/i);
});

test('scripted 4-turn GPA conversation: target, first cap, second cap, accept', async () => {
  const courses = db.current.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours }));
  const expected = (constraints) =>
    planGpa({ currentGpa: 2.9, completedHours: 100, courses, targetGpa: 2.4, numTerms: 1, constraints, futureTermHours: 28 });

  const t1 = await send('I want to bring my GPA from 2.9 to 2.4').expect(200);
  const sessionId = t1.body.data.sessionId;
  const plan1 = t1.body.data.plan;
  const exp1 = expected([]);
  assert.equal(plan1.status, 'needs_more_terms');
  assert.equal(plan1.minTermsNeeded, exp1.minTermsNeeded);
  assert.deepEqual(plan1.rows.map((r) => r.targetGrade), exp1.rows.map((r) => r.targetGrade));
  assert.match(t1.body.data.reply, /estimate/i);

  const t2 = await send("I can't get above a C in Compilers", sessionId).expect(200);
  const plan2 = t2.body.data.plan;
  const exp2 = expected([{ courseCode: 'CSEN 1003', bestPossibleGrade: 'C' }]);
  assert.equal(plan2.rows.find((r) => r.code === 'CSEN 1003').cap, 3.0);
  assert.equal(plan2.projectedGpa, exp2.projectedGpa);
  assert.deepEqual(plan2.rows.map((r) => r.targetGrade), exp2.rows.map((r) => r.targetGrade));

  const t3 = await send('Networks max B', sessionId).expect(200);
  const plan3 = t3.body.data.plan;
  const exp3 = expected([
    { courseCode: 'CSEN 1003', bestPossibleGrade: 'C' },
    { courseCode: 'CSEN 601', bestPossibleGrade: 'B' },
  ]);
  assert.equal(plan3.rows.find((r) => r.code === 'CSEN 1003').cap, 3.0, 'first cap is kept');
  assert.equal(plan3.rows.find((r) => r.code === 'CSEN 601').cap, 2.0);
  assert.equal(plan3.minTermsNeeded, exp3.minTermsNeeded);
  assert.deepEqual(plan3.rows.map((r) => r.targetGrade), exp3.rows.map((r) => r.targetGrade));

  const t4 = await send('Looks good, thanks!', sessionId).expect(200);
  assert.equal(t4.body.data.mode, 'rules');
  assert.match(t4.body.data.reply, /target GPA 2\.4/);

  const stored = await ChatSession.findById(sessionId).lean();
  assert.equal(stored.messages.length, 8);
  assert.equal(stored.plannerState.constraints.length, 2);
});

test('asks one clarifying question when no target is known', async () => {
  const res = await send('Plan my GPA please').expect(200);
  assert.match(res.body.data.reply, /What GPA would you like to reach/);
});

test('answers the target question step by step and never uses a target the model made up', async () => {
  const t1 = await send('Plan my GPA').expect(200);
  const sessionId = t1.body.data.sessionId;
  assert.match(t1.body.data.reply, /What GPA would you like to reach/);

  // The model would pass an invented target of 3 if it were asked.
  fakeLlm.nextToolCalls = [{ name: 'plan_gpa', arguments: { targetGpa: 3, numTerms: 4 } }];
  const t2 = await send('by graduation', sessionId).expect(200);
  assert.equal(t2.body.data.plan, null, 'no plan without a target from the student');
  assert.match(t2.body.data.reply, /reach by graduation/);
  fakeLlm.nextToolCalls = null;

  const t3 = await send('1.3', sessionId).expect(200);
  const plan = t3.body.data.plan;
  assert.equal(plan.targetGpa, 1.3);
  assert.ok(plan.termsUsed > 1, 'the by-graduation horizon is kept');
  assert.equal(t3.body.data.mode, 'rules', 'plans are sent in the exact built-in wording');
  assert.match(t3.body.data.reply, /estimate/i);
});

test('a GPA tool call chosen by the model uses only the numbers the student wrote', async () => {
  fakeLlm.nextToolCalls = [{ name: 'plan_gpa', arguments: { targetGpa: 3 } }];
  const res = await send('how should I do on my exams').expect(200);
  fakeLlm.nextToolCalls = null;
  assert.equal(res.body.data.plan, null);
  assert.match(res.body.data.reply, /What GPA would you like to reach/);
});

test('sessions are private to their owner', async () => {
  const res = await send('What is my current GPA?').expect(200);
  const { sessionId } = res.body.data;
  assert.match(res.body.data.reply, /2\.9/);
  await request(app).get(`/api/chat/${sessionId}`).set('Authorization', tokenFor(db.other._id, 'advising-student')).expect(404);
  const own = await request(app).get(`/api/chat/${sessionId}`).set('Authorization', tokenFor(db.student._id, 'advising-student')).expect(200);
  assert.equal(own.body.data.messages.length, 2);
  await request(app).delete(`/api/chat/${sessionId}`).set('Authorization', tokenFor(db.other._id, 'advising-student')).expect(404);
  await request(app).delete(`/api/chat/${sessionId}`).set('Authorization', tokenFor(db.student._id, 'advising-student')).expect(200);
});

test('rate limit returns 429 after too many messages', async () => {
  for (let i = 0; i < env.chat.rateLimitPerMinute; i += 1) await send('').expect(400);
  const limited = await send('hello').expect(429);
  assert.match(limited.body.message, /too quickly/);
});

test('rate limiter counts per user and frees up after the window', async () => {
  let now = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 2, now: () => now });
  const mini = express();
  mini.use((req, res, next) => {
    req.user = { id: req.headers['x-user'] };
    next();
  });
  mini.get('/', limiter, (req, res) => res.json({ ok: true }));
  await request(mini).get('/').set('x-user', 'a').expect(200);
  await request(mini).get('/').set('x-user', 'a').expect(200);
  await request(mini).get('/').set('x-user', 'a').expect(429);
  await request(mini).get('/').set('x-user', 'b').expect(200);
  now = 1500;
  await request(mini).get('/').set('x-user', 'a').expect(200);
});

test('grounding check rejects invented numbers and course codes', () => {
  assert.equal(isGrounded('You need 1.7 in CSEN 601.', 'CSEN 601 (4 h): 1.7 (B+)'), true);
  assert.equal(isGrounded('You need 1.3 in CSEN 601.', 'CSEN 601 (4 h): 1.7 (B+)'), false);
  assert.equal(isGrounded('Take CSEN 999.', 'CSEN 601'), false);
});
