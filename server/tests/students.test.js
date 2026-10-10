import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('assign advisor rejects missing advisor with 400', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .send({});
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('assign advisor rejects empty advisor string with 400', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
    .send({ advisorId: '   ' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('assign advisor returns 503 when database is disconnected', async () => {
  const response = await request(app)
    .put('/api/students/507f1f77bcf86cd799439011/advisor')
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
  const response = await request(app).get('/api/students');
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('get student by id returns 503 when database is disconnected', async () => {
  const response = await request(app).get('/api/students/507f1f77bcf86cd799439011');
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});
