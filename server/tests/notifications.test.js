import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

// These tests need no database: the authenticate middleware rejects the request
// before any query runs. They also prove the REAL router is mounted, because the old
// placeholder router would have answered the list request with 200 and no login.

test('Notifications API - blocks unauthenticated list requests', async () => {
  const response = await request(app).get('/api/notifications');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('Notifications API - blocks unauthenticated read-status updates', async () => {
  const response = await request(app).patch('/api/notifications/660c1d4285e6b12a83e01234/read');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('Notifications API - blocks unauthenticated mark-all-read', async () => {
  const response = await request(app).patch('/api/notifications/mark-all-read');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});