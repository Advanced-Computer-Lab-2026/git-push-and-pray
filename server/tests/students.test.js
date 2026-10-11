import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('assign advisor rejects missing advisor with 400', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor').set('x-role', 'coordinator')
    .send({});
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects empty advisor string with 400', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor').set('x-role', 'coordinator')
    .send({ advisorId: '   ' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('assign advisor returns 503 when database is disconnected', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor').set('x-role', 'coordinator')
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects non-coordinator role token with 403', async () => {
  const studentPayload = Buffer.from(
    JSON.stringify({ role: 'advising-student', email: 'student@student.guc.edu.eg' })
  ).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${studentPayload}.signature`;

  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .set('Authorization', `Bearer ${token}`)
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects advisor role token with 403', async () => {
  const advisorPayload = Buffer.from(
    JSON.stringify({ role: 'advisor', email: 'advisor@guc.edu.eg' })
  ).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${advisorPayload}.signature`;

  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .set('Authorization', `Bearer ${token}`)
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects malformed token with 401', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .set('Authorization', 'Bearer invalid-token-string')
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects inactive account token with 403', async () => {
  const inactivePayload = Buffer.from(
    JSON.stringify({ role: 'coordinator', accountStatus: 'inactive' })
  ).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${inactivePayload}.signature`;

  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .set('Authorization', `Bearer ${token}`)
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('students list returns 503 when database is disconnected', async () => {
  const response = await request(app).get('/api/students').set('x-role', 'coordinator');
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('get student by id returns 503 when database is disconnected', async () => {
  const response = await request(app).get('/api/students/507f1f77bcf86cd799439011').set('x-role', 'coordinator');
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('student directory and advisor assignment reject anonymous requests with 401', async () => {
  const list = await request(app).get('/api/students');
  assert.equal(list.status, 401);

  const assign = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });
  assert.equal(assign.status, 401);

  const status = await request(app)
    .patch('/api/students/507f1f77bcf86cd799439011/account-status')
    .send({ accountStatus: 'inactive' });
  assert.equal(status.status, 401);
});

test('only Coordinators assign advisors (Req 14)', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .set('x-role', 'administrator')
    .send({ advisorEmail: 'advisor.test@guc.edu.eg' });
  assert.equal(response.status, 403);
});

test('only Administrators activate or deactivate accounts (Req 10)', async () => {
  const response = await request(app)
    .patch('/api/students/507f1f77bcf86cd799439011/account-status')
    .set('x-role', 'coordinator')
    .send({ accountStatus: 'inactive' });
  assert.equal(response.status, 403);
});

test('students cannot open other students in the directory (Req 4)', async () => {
  const response = await request(app)
    .get('/api/students/507f1f77bcf86cd799439011')
    .set('x-role', 'advising-student');
  assert.equal(response.status, 403);
});
