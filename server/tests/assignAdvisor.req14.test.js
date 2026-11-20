// Req 14: a Coordinator assigns or reassigns an advisor to ADVISING students only.
// Controller-level tests with mocked models (no database needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Notification from '../src/models/Notification.js';
import StudentProfile, { StudentSearchProfile } from '../src/models/StudentProfile.js';
import { assignAdvisorToStudent } from '../src/controllers/studentController.js';

const ADVISOR_ID = '64f0000000000000000000a1';
const OLD_ADVISOR_ID = '64f0000000000000000000a2';
const PROFILE_ID = '64f0000000000000000000b1';
const STUDENT_USER_ID = '64f0000000000000000000c1';

const advisor = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(ADVISOR_ID),
  fullName: 'Mona Adel',
  email: 'seed.advisor1@guc.edu.eg',
  role: 'advisor',
  advisingStatus: 'active',
  accountStatus: 'active',
  ...overrides,
});

const responseRecorder = () => ({
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

// Runs the controller with the given users/profile and returns { status, body, error, profile }.
async function runAssign({ users, profile, params = { id: PROFILE_ID }, body = { advisorId: ADVISOR_ID } }) {
  const notifications = [];
  const originals = {
    readyState: mongoose.connection.readyState,
    findById: User.findById,
    findOne: User.findOne,
    findByIdAndUpdate: User.findByIdAndUpdate,
    profileFindOne: StudentProfile.findOne,
    profileFindById: StudentProfile.findById,
    bulkWrite: StudentSearchProfile.bulkWrite,
    createNotification: Notification.create,
  };
  mongoose.connection.readyState = 1;
  User.findById = async (id) => users[String(id)] ?? null;
  User.findOne = async () => null;
  User.findByIdAndUpdate = async () => null;
  StudentProfile.findOne = async (filter) => {
    if (!profile) return null;
    const ids = (filter.$or || []).flatMap((clause) => Object.values(clause)).map(String);
    return ids.includes(String(profile._id)) || filter.studentId === profile.studentId ? profile : null;
  };
  StudentProfile.findById = () => {
    const chain = { populate: () => chain, then: (resolve) => resolve(profile) };
    return chain;
  };
  StudentSearchProfile.bulkWrite = async () => ({});
  Notification.create = async (document) => {
    notifications.push(document);
    return document;
  };

  const res = responseRecorder();
  let error = null;
  try {
    await assignAdvisorToStudent({ params, body }, res, (err) => { error = err; });
  } finally {
    mongoose.connection.readyState = originals.readyState;
    User.findById = originals.findById;
    User.findOne = originals.findOne;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    StudentProfile.findOne = originals.profileFindOne;
    StudentProfile.findById = originals.profileFindById;
    StudentSearchProfile.bulkWrite = originals.bulkWrite;
    Notification.create = originals.createNotification;
  }
  return {
    status: error ? error.statusCode : res.statusCode,
    message: error?.message ?? res.body?.message,
    profile,
    notifications,
  };
}

const studentProfile = (overrides = {}) => {
  const profile = {
    _id: new mongoose.Types.ObjectId(PROFILE_ID),
    user: new mongoose.Types.ObjectId(STUDENT_USER_ID),
    studentId: '52-10001',
    advisor: null,
    advisorHistory: [],
    saved: 0,
    async save() { this.saved += 1; },
    ...overrides,
  };
  return profile;
};

test('Req 14: assigning an advisor to a NORMAL student is rejected with 400 and nothing is saved', async () => {
  const profile = studentProfile();
  const result = await runAssign({
    profile,
    users: {
      [ADVISOR_ID]: advisor(),
      [STUDENT_USER_ID]: { _id: STUDENT_USER_ID, role: 'normal-student' },
    },
  });
  assert.equal(result.status, 400);
  assert.equal(result.message, 'Advisors can only be assigned to advising students.');
  assert.equal(profile.saved, 0);
  assert.equal(profile.advisor, null);
});

test('Req 14: a non-student account id (e.g. a coordinator) is rejected with 400', async () => {
  const result = await runAssign({
    profile: null,
    params: { id: STUDENT_USER_ID },
    users: {
      [ADVISOR_ID]: advisor(),
      [STUDENT_USER_ID]: { _id: STUDENT_USER_ID, role: 'coordinator' },
    },
  });
  assert.equal(result.status, 400);
  assert.equal(result.message, 'Advisors can only be assigned to advising students.');
});

test('Req 14: an unknown student id is rejected with 404', async () => {
  const result = await runAssign({
    profile: null,
    params: { id: '64f0000000000000000000ff' },
    users: { [ADVISOR_ID]: advisor() },
  });
  assert.equal(result.status, 404);
  assert.equal(result.message, 'Advising student not found.');
});

test('Req 14: only active advisors can be assigned (removed advisor -> 400)', async () => {
  const result = await runAssign({
    profile: studentProfile(),
    users: {
      [ADVISOR_ID]: advisor({ advisingStatus: 'removed' }),
      [STUDENT_USER_ID]: { _id: STUDENT_USER_ID, role: 'advising-student' },
    },
  });
  assert.equal(result.status, 400);
  assert.equal(result.message, 'This advisor has been removed from advising.');
});

test('Req 14: reassigning an ADVISING student saves the new advisor and keeps the advisor history', async () => {
  const profile = studentProfile({
    advisor: new mongoose.Types.ObjectId(OLD_ADVISOR_ID),
    advisorHistory: [{ advisor: new mongoose.Types.ObjectId(OLD_ADVISOR_ID), assignedAt: new Date('2026-01-01'), removedAt: null }],
  });
  const result = await runAssign({
    profile,
    users: {
      [ADVISOR_ID]: advisor(),
      [STUDENT_USER_ID]: { _id: STUDENT_USER_ID, role: 'advising-student' },
    },
  });
  assert.equal(result.status, 200);
  assert.equal(result.message, 'Advisor reassigned successfully.');
  assert.equal(profile.saved, 1);
  assert.equal(String(profile.advisor), ADVISOR_ID);
  assert.equal(profile.advisorHistory.length, 2);
  assert.ok(profile.advisorHistory[0].removedAt instanceof Date, 'previous assignment is closed, not deleted');
  assert.equal(profile.advisorHistory[0].reason, 'reassigned');
  assert.equal(String(profile.advisorHistory[1].advisor), ADVISOR_ID);
});

test('Req 119: assigning an advising student notifies the newly assigned advisor with a deep link', async () => {
  const profile = studentProfile();
  const result = await runAssign({
    profile,
    users: {
      [ADVISOR_ID]: advisor(),
      [STUDENT_USER_ID]: {
        _id: new mongoose.Types.ObjectId(STUDENT_USER_ID),
        fullName: 'Hana Student',
        role: 'advising-student',
      },
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.notifications.length, 1);
  assert.equal(String(result.notifications[0].recipient), ADVISOR_ID);
  assert.equal(result.notifications[0].eventType, 'advisor_student_assigned');
  assert.match(result.notifications[0].message, /Hana Student \(52-10001\)/);
  assert.equal(result.notifications[0].link, `/advisor/students/${STUDENT_USER_ID}`);
  assert.equal(result.notifications[0].metadata.studentId, '52-10001');
});

test('Req 14: only Coordinators may call the assign endpoint', async () => {
  for (const role of ['administrator', 'advisor', 'advising-student', 'normal-student']) {
    const response = await request(app)
      .put(`/api/students/${PROFILE_ID}/advisor`)
      .set('x-role', role)
      .send({ advisorId: ADVISOR_ID });
    assert.equal(response.status, 403, role);
  }
  const anonymous = await request(app).put(`/api/students/${PROFILE_ID}/advisor`).send({ advisorId: ADVISOR_ID });
  assert.equal(anonymous.status, 401);
});
