import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import { getLlmClient, setLlmClient } from '../src/services/chat/chatService.js';

// "Do it for me" assistant: the server only interprets a command into one of the user's own
// actions or pages; it never performs anything itself.
const original = getLlmClient();
afterEach(() => setLlmClient(original));

const fakeLlm = (toolCall, available = true) => ({
  status: async () => ({ available }),
  chat: async () => ({ content: '', toolCalls: toolCall ? [toolCall] : [] }),
});
const catalog = {
  actions: [{ id: 'apply_as_tutor', description: 'Apply to tutor a course', params: ['course'] }],
  pages: [{ to: '/wallet', label: 'My Wallet' }],
};
// A fresh user per request keeps the per-user chat rate limit out of these tests.
const interpret = (role, body) => {
  const id = String(new mongoose.Types.ObjectId());
  const token = createMockToken({ _id: id, id, role, accountStatus: 'active', advisingStatus: 'active' });
  return request(app).post('/api/assistant/interpret').set('Authorization', `Bearer ${token}`).send(body);
};

test('every signed-in role can use it; anonymous users cannot', async () => {
  setLlmClient(fakeLlm(null));
  for (const role of ['normal-student', 'advising-student', 'advisor', 'coordinator', 'administrator']) {
    const res = await interpret(role, { message: 'hello', ...catalog });
    assert.equal(res.status, 200, role);
  }
  const anonymous = await request(app).post('/api/assistant/interpret').send({ message: 'hi', ...catalog });
  assert.equal(anonymous.status, 401);
});

test('returns the chosen action with only its declared parameters', async () => {
  setLlmClient(fakeLlm({ name: 'apply_as_tutor', arguments: { course: 'CSEN 301', admin: 'true' } }));
  const res = await interpret('advising-student', { message: 'I wanna teach data structures', ...catalog });
  assert.deepEqual(res.body.data, { available: true, actionId: 'apply_as_tutor', params: { course: 'CSEN 301' } });
});

test('ignores actions and pages the user was not offered', async () => {
  setLlmClient(fakeLlm({ name: 'delete_everything', arguments: {} }));
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.actionId, null);

  setLlmClient(fakeLlm({ name: 'open_page', arguments: { to: '/admin/secret' } }));
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.actionId, null);

  setLlmClient(fakeLlm({ name: 'open_page', arguments: { to: '/wallet' } }));
  assert.deepEqual((await interpret('advisor', { message: 'money', ...catalog })).body.data.params, { to: '/wallet' });
});

test('reports when the model is offline and validates input', async () => {
  setLlmClient(fakeLlm(null, false));
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.available, false);
  assert.equal((await interpret('advisor', { message: '', ...catalog })).status, 400);
  assert.equal((await interpret('advisor', { message: 'x', actions: 'nope', pages: [] })).status, 400);
});
