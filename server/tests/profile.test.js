import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('Profile API - blocks unauthenticated requests to /api/users/profile/me', async () => {
  const response = await request(app).get('/api/users/profile/me');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('Profile API - blocks unauthenticated requests to parameterized profile query', async () => {
  const response = await request(app).get('/api/users/660c1d4285e6b12a83e01234/profile');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});
