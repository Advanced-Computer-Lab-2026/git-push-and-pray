import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('health endpoint reports running API', async () => { const response = await request(app).get('/health'); assert.equal(response.status, 200); assert.equal(response.body.success, true); });

test('Req 58 advising preference route requires an authenticated Advisor or Coordinator', async () => {
  const response = await request(app)
    .get('/api/advising/students/507f1f77bcf86cd799439011/preferences?termId=507f1f77bcf86cd799439012');

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('course catalogue API requires authentication and limits changes to catalogue managers', async () => {
  const unauthenticated = await request(app).get('/api/courses');
  assert.equal(unauthenticated.status, 401);

  const unauthorizedMutation = await request(app)
    .post('/api/courses')
    .set('x-role', 'advisor')
    .send({ code: 'CSEN 101', name: 'Introduction to Programming' });
  assert.equal(unauthorizedMutation.status, 403);
});
