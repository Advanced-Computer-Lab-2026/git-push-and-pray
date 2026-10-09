import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('advisor lookup rejects a non-GUC email', async () => {
  const response = await request(app).get('/api/advisors/lookup').query({ email: 'someone@gmail.com' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('advisor lookup returns 503 when the database is disconnected', async () => {
  const response = await request(app).get('/api/advisors/lookup').query({ email: 'jane.doe@guc.edu.eg' });
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisor removal rejects a missing email with 400', async () => {
  const response = await request(app).delete('/api/advisors').send({});
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('advisor removal rejects a non-GUC email with 400', async () => {
  const response = await request(app).delete('/api/advisors').send({ email: 'someone@gmail.com' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('advisor removal returns 503 when the database is disconnected', async () => {
  const response = await request(app).delete('/api/advisors').send({ email: 'jane.doe@guc.edu.eg' });
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisor removal rejects non-coordinator role token with 403', async () => {
  const studentPayload = Buffer.from(JSON.stringify({ role: 'advising-student', email: 's@student.guc.edu.eg' })).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${studentPayload}.signature`;
  const response = await request(app)
    .delete('/api/advisors')
    .set('Authorization', `Bearer ${token}`)
    .send({ email: 'advisor@guc.edu.eg' });
  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('advisor removal rejects malformed token with 401', async () => {
  const response = await request(app)
    .delete('/api/advisors')
    .set('Authorization', 'Bearer invalid-not-json-token')
    .send({ email: 'advisor@guc.edu.eg' });
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('advisor removal rejects inactive/removed advisor token with 403', async () => {
  const inactivePayload = Buffer.from(JSON.stringify({ role: 'coordinator', accountStatus: 'inactive' })).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${inactivePayload}.signature`;
  const response = await request(app)
    .delete('/api/advisors')
    .set('Authorization', `Bearer ${token}`)
    .send({ email: 'advisor@guc.edu.eg' });
  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('advisor add rejects a missing email with 400', async () => {
  const response = await request(app).post('/api/advisors').send({});
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('advisor add rejects a non-GUC email with 400', async () => {
  const response = await request(app).post('/api/advisors').send({ email: 'someone@gmail.com' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('advisor add returns 503 when the database is disconnected', async () => {
  const response = await request(app).post('/api/advisors').send({ email: 'jane.doe@guc.edu.eg' });
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisor add rejects non-coordinator role token with 403', async () => {
  const studentPayload = Buffer.from(JSON.stringify({ role: 'advising-student', email: 's@student.guc.edu.eg' })).toString('base64url');
  const token = `eyJhbGciOiJub25lIn0.${studentPayload}.signature`;
  const response = await request(app)
    .post('/api/advisors')
    .set('Authorization', `Bearer ${token}`)
    .send({ email: 'advisor1@guc.edu.eg' });
  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});
