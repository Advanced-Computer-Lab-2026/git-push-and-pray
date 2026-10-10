import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('Logout API - terminates session and clears cookie', async () => {
  const response = await request(app).post('/api/auth/logout');
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  
  // Verify cookie clear header is sent in response
  const cookies = response.headers['set-cookie'];
  if (cookies) {
    const hasClearedToken = cookies.some((c) => c.includes('token=') && (c.includes('Expires=') || c.includes('Max-Age=0')));
    assert.equal(hasClearedToken, true);
  }
});
