import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('health endpoint reports running API', async () => { const response = await request(app).get('/health'); assert.equal(response.status, 200); assert.equal(response.body.success, true); });

test('student directory reports a database error when disconnected', async () => {
  const response = await request(app).get('/api/students');
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('student account status rejects invalid values and invalid student IDs', async () => {
  const invalidStatus = await request(app)
    .patch('/api/students/64f000000000000000000001/account-status')
    .send({ accountStatus: 'deleted' });
  assert.equal(invalidStatus.status, 400);
  assert.equal(invalidStatus.body.success, false);

  const invalidId = await request(app)
    .patch('/api/students/not-a-student-id/account-status')
    .send({ accountStatus: 'inactive' });
  assert.equal(invalidId.status, 400);
  assert.equal(invalidId.body.success, false);
});

test('student account status reports a database error when disconnected', async () => {
  const response = await request(app)
    .patch('/api/students/64f000000000000000000001/account-status')
    .send({ accountStatus: 'inactive' });
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});
