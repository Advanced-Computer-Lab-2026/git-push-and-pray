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
