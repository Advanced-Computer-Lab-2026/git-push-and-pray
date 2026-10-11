// Req 15: an Advising Student views the name and GUC email of their own assigned advisor.
// Controller tests use mocked models (no database); route tests check access rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { getMyAdvisor } from '../src/controllers/studentController.js';

const STUDENT_USER_ID = '64f0000000000000000000c1';

async function runGetMyAdvisor(profile, user = { _id: STUDENT_USER_ID, role: 'advising-student' }) {
  const originals = { readyState: mongoose.connection.readyState, findOne: StudentProfile.findOne };
  let queried;
  mongoose.connection.readyState = 1;
  StudentProfile.findOne = (filter) => {
    queried = filter;
    return { populate: async () => profile };
  };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let error = null;
  try {
    await getMyAdvisor({ user }, res, (err) => { error = err; });
  } finally {
    mongoose.connection.readyState = originals.readyState;
    StudentProfile.findOne = originals.findOne;
  }
  return { status: error ? error.statusCode : res.statusCode, body: res.body, error, queried };
}

test('Req 15: returns only the full name and GUC email of the assigned advisor', async () => {
  const result = await runGetMyAdvisor({
    advisor: {
      _id: '64f0000000000000000000a1',
      fullName: 'Mona Adel',
      email: 'seed.advisor1@guc.edu.eg',
      role: 'advisor',
      advisingStatus: 'active',
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data, { advisor: { fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg' } });
});

test('Req 15: looks up the profile of the logged-in student only', async () => {
  const result = await runGetMyAdvisor({ advisor: null });
  assert.deepEqual(result.queried, { user: STUDENT_USER_ID });
});

test('Req 15: a student without an advisor gets advisor = null', async () => {
  const result = await runGetMyAdvisor({ advisor: null });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.advisor, null);
  assert.equal(result.body.message, 'No advisor has been assigned to you yet.');
});

test('Req 15: an advisor removed from the advising system (Req 12) is not shown', async () => {
  const result = await runGetMyAdvisor({
    advisor: { fullName: 'Old Advisor', email: 'old@guc.edu.eg', role: 'advisor', advisingStatus: 'removed' },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.advisor, null);
});

test('Req 15: a student without a profile gets 404', async () => {
  const result = await runGetMyAdvisor(null);
  assert.equal(result.status, 404);
});

test('Req 15: only advising students may call GET /api/students/me/advisor', async () => {
  const anonymous = await request(app).get('/api/students/me/advisor');
  assert.equal(anonymous.status, 401);

  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    const response = await request(app).get('/api/students/me/advisor').set('x-role', role);
    assert.equal(response.status, 403, role);
  }
});
