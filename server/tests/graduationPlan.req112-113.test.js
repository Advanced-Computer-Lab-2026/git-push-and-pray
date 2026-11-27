import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import GraduationPlan from '../src/models/GraduationPlan.js';
import Notification from '../src/models/Notification.js';
import { NOTIFICATION_EVENT_TYPES } from '../src/constants/notificationEvents.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/graduation-plans';
const COORDINATOR_ID = '64f000000000000000000001';
const asCoordinator = (req) => req.set('x-role', 'coordinator');

const advisors = {
  tariq: {
    _id: oid(),
    fullName: 'Dr. Tariq Mostafa',
    email: 'tariq.mostafa@guc.edu.eg',
    role: 'advisor',
  },
  nadia: {
    _id: oid(),
    fullName: 'Dr. Nadia Mansour',
    email: 'nadia.mansour@guc.edu.eg',
    role: 'advisor',
  },
};

const students = {
  alpha: {
    userId: oid(),
    profileId: oid(),
    studentId: '58-10101',
    fullName: 'Youssef Karim',
    email: 'youssef.karim@student.guc.edu.eg',
  },
  beta: {
    userId: oid(),
    profileId: oid(),
    studentId: '58-20202',
    fullName: 'Salma Hassan',
    email: 'salma.hassan@student.guc.edu.eg',
  },
};

const planIds = {
  submittedAlpha: oid(),
  submittedBeta: oid(),
  draftAlpha: oid(),
  acceptedBeta: oid(),
};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await GraduationPlan.init();

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    {
      _id: new mongoose.Types.ObjectId(COORDINATOR_ID),
      fullName: 'Test Coordinator',
      email: 'coordinator@guc.edu.eg',
      role: 'coordinator',
    },
    advisors.tariq,
    advisors.nadia,
    {
      _id: students.alpha.userId,
      fullName: students.alpha.fullName,
      email: students.alpha.email,
      role: 'advising-student',
    },
    {
      _id: students.beta.userId,
      fullName: students.beta.fullName,
      email: students.beta.email,
      role: 'advising-student',
    },
  ]);
  await db.collection('studentprofiles').insertMany([
    {
      _id: students.alpha.profileId,
      user: students.alpha.userId,
      studentId: students.alpha.studentId,
      studentType: 'Advising Student',
      major: 'Computer Science',
      currentSemester: 5,
      advisor: advisors.tariq._id,
      pendingRequestTypes: ['Graduation Plan', 'Extra Hours'],
    },
    {
      _id: students.beta.profileId,
      user: students.beta.userId,
      studentId: students.beta.studentId,
      studentType: 'Advising Student',
      major: 'Media Engineering',
      currentSemester: 7,
      advisor: advisors.nadia._id,
      pendingRequestTypes: ['Graduation Plan'],
    },
  ]);
  await db.collection('graduationplans').insertMany([
    {
      _id: planIds.submittedAlpha,
      student: students.alpha.profileId,
      advisor: advisors.tariq._id,
      status: 'Submitted',
      submittedAt: new Date('2026-04-02T10:00:00.000Z'),
    },
    {
      _id: planIds.submittedBeta,
      student: students.beta.profileId,
      advisor: advisors.nadia._id,
      status: 'Submitted',
      submittedAt: new Date('2026-04-05T14:00:00.000Z'),
    },
    {
      _id: planIds.draftAlpha,
      student: students.alpha.profileId,
      advisor: advisors.tariq._id,
      status: 'Draft',
      submittedAt: null,
    },
    {
      _id: planIds.acceptedBeta,
      student: students.beta.profileId,
      advisor: advisors.nadia._id,
      status: 'Accepted',
      submittedAt: new Date('2026-03-20T09:00:00.000Z'),
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 112: Search submitted plans by student ID or Advisor identity', async () => {
  const all = await asCoordinator(request(app).get(BASE));
  assert.equal(all.status, 200, all.text);
  assert.equal(all.body.data.total, 2);
  assert.deepEqual(
    all.body.data.plans.map((plan) => plan.id),
    [String(planIds.submittedBeta), String(planIds.submittedAlpha)],
  );
  assert.equal(all.body.data.plans[0].student.studentId, students.beta.studentId);
  assert.equal(all.body.data.plans[0].advisor.fullName, advisors.nadia.fullName);

  const byStudentId = await asCoordinator(request(app).get(BASE).query({ search: students.alpha.studentId }));
  assert.equal(byStudentId.status, 200, byStudentId.text);
  assert.deepEqual(byStudentId.body.data.plans.map((plan) => plan.id), [String(planIds.submittedAlpha)]);

  const byAdvisorName = await asCoordinator(request(app).get(BASE).query({ search: 'Tariq Mostafa' }));
  assert.equal(byAdvisorName.status, 200, byAdvisorName.text);
  assert.deepEqual(byAdvisorName.body.data.plans.map((plan) => plan.id), [String(planIds.submittedAlpha)]);

  const byAdvisorEmail = await asCoordinator(
    request(app).get(BASE).query({ search: 'TARIQ.MOSTAFA@GUC.EDU.EG' }),
  );
  assert.equal(byAdvisorEmail.status, 200, byAdvisorEmail.text);
  assert.deepEqual(byAdvisorEmail.body.data.plans.map((plan) => plan.id), [String(planIds.submittedAlpha)]);

  const escaped = await asCoordinator(request(app).get(BASE).query({ search: '.*' }));
  assert.equal(escaped.status, 200, escaped.text);
  assert.equal(escaped.body.data.total, 0);
});

test('Req 113: Coordinator acceptance confirms the plan and records the response note', async () => {
  const res = await asCoordinator(request(app).post(`${BASE}/${planIds.submittedAlpha}/accept`)).send({
    responseNote: 'The remaining requirements can be completed within one year.',
  });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.plan.status, 'Accepted');
  assert.equal(res.body.data.plan.lastDecision, 'Accepted');
  assert.equal(res.body.data.plan.responseNote, 'The remaining requirements can be completed within one year.');
  assert.equal(res.body.data.plan.reviewedBy.id, COORDINATOR_ID);
  assert.ok(res.body.data.plan.reviewedAt);

  const saved = await GraduationPlan.findById(planIds.submittedAlpha).lean();
  assert.equal(saved.status, 'Accepted');
  assert.equal(saved.lastDecision, 'Accepted');
  assert.equal(saved.responseNote, 'The remaining requirements can be completed within one year.');
  assert.equal(String(saved.reviewedBy), COORDINATOR_ID);
  assert.ok(saved.reviewedAt instanceof Date);
  assert.ok(await Notification.exists({
    recipient: students.alpha.userId,
    eventType: NOTIFICATION_EVENT_TYPES.GRADUATION_PLAN_ACCEPTED,
  }));
  // Req 52: no submitted plan awaits a decision any more; other pending types are kept.
  const profile = await mongoose.connection.db.collection('studentprofiles').findOne({ _id: students.alpha.profileId });
  assert.deepEqual(profile.pendingRequestTypes, ['Extra Hours']);
});

test('Req 113: Coordinator rejection returns the plan to a private draft with the response note', async () => {
  const res = await asCoordinator(request(app).post(`${BASE}/${planIds.submittedBeta}/reject`)).send({
    responseNote: 'Please revise the proposed course placement.',
  });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.plan.status, 'Draft');
  assert.equal(res.body.data.plan.lastDecision, 'Rejected');
  assert.equal(res.body.data.plan.responseNote, 'Please revise the proposed course placement.');
  assert.equal(res.body.data.plan.reviewedBy.id, COORDINATOR_ID);
  assert.ok(res.body.data.plan.reviewedAt);

  const saved = await GraduationPlan.findById(planIds.submittedBeta).lean();
  assert.equal(saved.status, 'Draft');
  assert.equal(saved.lastDecision, 'Rejected');
  assert.equal(saved.responseNote, 'Please revise the proposed course placement.');
  const profile = await mongoose.connection.db.collection('studentprofiles').findOne({ _id: students.beta.profileId });
  assert.deepEqual(profile.pendingRequestTypes, []);

  const advisorNotification = await Notification.findOne({
    recipient: advisors.nadia._id,
    eventType: NOTIFICATION_EVENT_TYPES.ADVISOR_GRADUATION_PLAN_REJECTED,
  }).lean();
  assert.ok(advisorNotification);
  assert.equal(advisorNotification.link, `/graduation?planId=${planIds.submittedBeta}`);
  assert.equal(
    await Notification.exists({
      recipient: students.beta.userId,
      eventType: NOTIFICATION_EVENT_TYPES.ADVISOR_GRADUATION_PLAN_REJECTED,
    }),
    null,
  );

  const visiblePlans = await asCoordinator(request(app).get(BASE));
  assert.equal(visiblePlans.status, 200, visiblePlans.text);
  assert.deepEqual(visiblePlans.body.data.plans.map((plan) => plan.id), []);
});

test('Reqs 112-113: Invalid decisions, repeated decisions, and non-Coordinator access are rejected', async () => {
  const missingNote = await asCoordinator(request(app).post(`${BASE}/${planIds.draftAlpha}/reject`)).send({});
  assert.equal(missingNote.status, 400);
  const blankNote = await asCoordinator(request(app).post(`${BASE}/${planIds.draftAlpha}/reject`)).send({
    responseNote: '   ',
  });
  assert.equal(blankNote.status, 400);
  const longNote = await asCoordinator(request(app).post(`${BASE}/${planIds.draftAlpha}/accept`)).send({
    responseNote: 'a'.repeat(1001),
  });
  assert.equal(longNote.status, 400);

  assert.equal(
    (await asCoordinator(request(app).post('/api/graduation-plans/not-an-id/accept')).send({ responseNote: 'Valid note' }))
      .status,
    400,
  );
  assert.equal(
    (await asCoordinator(request(app).post(`${BASE}/${planIds.draftAlpha}/reject`)).send({ responseNote: 'Valid note' }))
      .status,
    404,
  );
  assert.equal(
    (await asCoordinator(request(app).post(`${BASE}/${planIds.submittedAlpha}/accept`)).send({ responseNote: 'Retry' }))
      .status,
    409,
  );

  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['advisor', 'normal-student', 'advising-student', 'administrator']) {
    assert.equal((await request(app).get(BASE).set('x-role', role)).status, 403, role);
    assert.equal(
      (await request(app).post(`${BASE}/${planIds.submittedBeta}/accept`).set('x-role', role).send({ responseNote: 'no' }))
        .status,
      403,
      role,
    );
    assert.equal(
      (await request(app).post(`${BASE}/${planIds.submittedBeta}/reject`).set('x-role', role).send({ responseNote: 'no' }))
        .status,
      403,
      role,
    );
  }
});
