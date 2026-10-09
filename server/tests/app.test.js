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
