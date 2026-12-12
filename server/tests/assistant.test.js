import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import { setLlmTransport, setLocalLlmTransport } from '../src/services/llm/jsonLlm.js';

// "Do it for me" assistant: the server only interprets a command into one of the user's own
// actions or pages; it never performs anything itself. The model providers are replaced by fakes.
const configuredProvider = process.env.LLM_PROVIDER;
beforeEach(() => { process.env.LLM_PROVIDER = 'api'; });
afterEach(() => {
  setLlmTransport();
  setLocalLlmTransport();
  if (configuredProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = configuredProvider;
});

let lastPrompt = null;
const fakeLlm = (reply) => setLlmTransport(async (system, user) => {
  lastPrompt = JSON.parse(user);
  if (reply instanceof Error) throw reply;
  return reply;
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
  fakeLlm({ actionId: null, params: {} });
  for (const role of ['normal-student', 'advising-student', 'advisor', 'coordinator', 'administrator']) {
    const res = await interpret(role, { message: 'hello', ...catalog });
    assert.equal(res.status, 200, role);
  }
  const anonymous = await request(app).post('/api/assistant/interpret').send({ message: 'hi', ...catalog });
  assert.equal(anonymous.status, 401);
});

test('analytics answers are restricted to coordinators and administrators', async () => {
  for (const role of ['normal-student', 'advising-student', 'advisor']) {
    const id = String(new mongoose.Types.ObjectId());
    const token = createMockToken({ _id: id, id, role, accountStatus: 'active', advisingStatus: 'active' });
    await request(app)
      .post('/api/assistant/analytics')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Which courses have seat shortages?' })
      .expect(403);
  }
  await request(app).post('/api/assistant/analytics').send({ question: 'Which courses have seat shortages?' }).expect(401);
  const id = String(new mongoose.Types.ObjectId());
  const token = createMockToken({ _id: id, id, role: 'coordinator', accountStatus: 'active' });
  await request(app)
    .post('/api/assistant/analytics')
    .set('Authorization', `Bearer ${token}`)
    .send({ question: '' })
    .expect(400);
});

test('returns the chosen action with only its declared parameters', async () => {
  fakeLlm({ actionId: 'apply_as_tutor', params: { course: 'CSEN 301', admin: 'true' } });
  const res = await interpret('advising-student', { message: 'I wanna teach data structures', ...catalog });
  assert.deepEqual(res.body.data, { available: true, model: 'hosted', actionId: 'apply_as_tutor', params: { course: 'CSEN 301' } });
});

test('provider preference can select local Ollama or the hosted API', async () => {
  const previousProvider = process.env.LLM_PROVIDER;
  const calls = [];
  try {
    process.env.LLM_PROVIDER = 'auto';
    setLocalLlmTransport(async () => {
      calls.push('ollama');
      return { actionId: 'open_page', params: { to: '/wallet' } };
    });
    setLlmTransport(async () => {
      calls.push('api');
      return { actionId: null, params: {} };
    });
    const local = (await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data;
    assert.equal(local.model, 'local');
    assert.deepEqual(calls, ['ollama']);

    process.env.LLM_PROVIDER = 'auto';
    setLocalLlmTransport(async () => {
      calls.push('ollama');
      throw new Error('Ollama is unavailable');
    });
    const fallback = (await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data;
    assert.equal(fallback.model, 'hosted');
    assert.deepEqual(calls, ['ollama', 'ollama', 'api']);

    process.env.LLM_PROVIDER = 'api';
    setLlmTransport(async () => {
      calls.push('api');
      return { actionId: 'open_page', params: { to: '/wallet' } };
    });
    setLocalLlmTransport(async () => {
      calls.push('ollama');
      throw new Error('Ollama should not be preferred in API mode');
    });
    const hosted = (await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data;
    assert.equal(hosted.model, 'hosted');
    assert.deepEqual(calls, ['ollama', 'ollama', 'api', 'api']);
  } finally {
    if (previousProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = previousProvider;
  }
});

test('ignores actions and pages the user was not offered', async () => {
  fakeLlm({ actionId: 'delete_everything', params: {} });
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.actionId, null);

  fakeLlm({ actionId: 'open_page', params: { to: '/admin/secret' } });
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.actionId, null);

  fakeLlm({ actionId: 'open_page', params: { to: '/wallet' } });
  assert.deepEqual((await interpret('advisor', { message: 'money', ...catalog })).body.data.params, { to: '/wallet' });
});

test('reports when the model is offline and validates input', async () => {
  fakeLlm(Object.assign(new Error('offline'), { status: 400 }));
  assert.equal((await interpret('advisor', { message: 'x', ...catalog })).body.data.available, false);
  assert.equal((await interpret('advisor', { message: '', ...catalog })).status, 400);
  assert.equal((await interpret('advisor', { message: 'x', actions: 'nope', pages: [] })).status, 400);
});

test('student IDs and emails are replaced before the LLM sees them, then restored', async () => {
  const withStudent = { ...catalog, actions: [...catalog.actions, { id: 'mark_schedule_ready', description: 'Mark a schedule ready', params: ['student'] }] };
  fakeLlm({ actionId: 'mark_schedule_ready', params: { student: 'STUDENT_1' } });
  const res = await interpret('advisor', { message: 'please finish 49-10005 and mail a@guc.edu.eg', ...withStudent });
  assert.equal(lastPrompt.request, 'please finish STUDENT_1 and mail EMAIL_1');
  assert.deepEqual(res.body.data, { available: true, model: 'hosted', actionId: 'mark_schedule_ready', params: { student: '49-10005' } });
});

test('asks a clarifying question with only offered actions when the request is vague', async () => {
  fakeLlm({ actionId: null, params: {}, candidates: ['apply_as_tutor', 'delete_everything', 'apply_as_tutor'], question: 'Do you mean applying as a tutor?' });
  const res = await interpret('advisor', { message: 'the tutor thing', ...catalog });
  assert.deepEqual(res.body.data, { available: true, actionId: null, params: {}, model: 'hosted', candidates: ['apply_as_tutor'], question: 'Do you mean applying as a tutor?' });
});

const choose = (body) => {
  const id = String(new mongoose.Types.ObjectId());
  const token = createMockToken({ _id: id, id, role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  return request(app).post('/api/assistant/choose').set('Authorization', `Bearer ${token}`).send(body);
};

test('maps a free-form answer to one of the offered choices, without personal IDs', async () => {
  fakeLlm({ index: 2 });
  const res = await choose({ message: 'the Monday one for 49-10005', question: 'Which slot?', choices: ['Sunday 8:30', 'Monday 10:15'] });
  assert.deepEqual(res.body.data, { available: true, model: 'hosted', index: 1 });
  assert.deepEqual(lastPrompt, { question: 'Which slot?', choices: ['Sunday 8:30', 'Monday 10:15'], reply: 'the Monday one for STUDENT_1' });

  fakeLlm({ index: 7 });
  assert.equal((await choose({ message: 'whatever', choices: ['a', 'b'] })).body.data.index, null);
  assert.equal((await choose({ message: 'x', choices: ['only one'] })).status, 400);
});

test('on the keyless free tier, a non-waiting request reports "busy" instead of queueing', async () => {
  setLlmTransport(); // the real HTTP client, with fetch replaced below
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes(':11434')) return new Response('{}', { status: 503 }); // no local model here
    calls += 1;
    return new Response(JSON.stringify({ error: { message: 'Free limit reached: 1 reply every 45 seconds per IP. Retry after 30s' } }), { status: 402 });
  };
  const saved = { key: process.env.LLM_API_KEY, legacy: process.env.PEER_TUTOR_LLM_API_KEY };
  delete process.env.LLM_API_KEY;
  delete process.env.PEER_TUTOR_LLM_API_KEY;
  try {
    const first = (await interpret('advisor', { message: 'hello', ...catalog, wait: false })).body.data;
    assert.equal(first.busy, true);
    assert.equal(first.available, false);
    assert.ok(first.retryIn >= 30);
    const second = (await interpret('advisor', { message: 'hello again', ...catalog, wait: false })).body.data;
    assert.equal(second.busy, true);
    assert.equal(calls, 1, 'the second request must not reach the AI service while it is rate-limited');
  } finally {
    globalThis.fetch = realFetch;
    if (saved.key !== undefined) process.env.LLM_API_KEY = saved.key;
    if (saved.legacy !== undefined) process.env.PEER_TUTOR_LLM_API_KEY = saved.legacy;
  }
});

test('a local model answers when the hosted model is rate-limited or failing', async () => {
  setLocalLlmTransport(async () => ({ actionId: 'open_page', params: { to: '/wallet' } }));

  // Hosted model failing (e.g. offline): the local model answers instead.
  fakeLlm(Object.assign(new Error('Service unavailable'), { status: 503 }));
  const failing = (await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data;
  assert.deepEqual(failing, { available: true, model: 'local', actionId: 'open_page', params: { to: '/wallet' } });

  // Hosted model rate-limited on the keyless tier: the local model answers at once.
  setLlmTransport();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Free limit reached. Retry after 40s' } }), { status: 402 });
  try {
    const busy = (await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data;
    assert.equal(busy.model, 'local');
    assert.equal(busy.actionId, 'open_page');
  } finally {
    globalThis.fetch = realFetch;
  }

  // Neither available: reported honestly.
  setLocalLlmTransport(async () => { throw new Error('not running'); });
  fakeLlm(Object.assign(new Error('Service unavailable'), { status: 503 }));
  assert.equal((await interpret('advisor', { message: 'money', ...catalog, wait: false })).body.data.available, false);
});

test('bounds hosted and local model waits for assistant interpretation', async () => {
  const timeouts = [];
  setLlmTransport(async (...args) => {
    timeouts.push(args[2].timeoutMs);
    throw new Error('hosted model offline');
  });
  setLocalLlmTransport(async (...args) => {
    timeouts.push(args[2].timeoutMs);
    return { actionId: 'open_page', params: { to: '/wallet' } };
  });
  const res = await interpret('advisor', { message: 'money', ...catalog, wait: false });
  assert.deepEqual(res.body.data, { available: true, model: 'local', actionId: 'open_page', params: { to: '/wallet' } });
  assert.deepEqual(timeouts, [12000, 12000]);
});

// Practice tests: the fake answers the writing prompt with `draft` and the answer-check prompt with `check`.
const fakeTutorLlm = ({ draft, check }) => {
  const calls = [];
  setLlmTransport(async (system, user) => {
    const body = JSON.parse(user);
    const writing = system.includes('writing a multiple-choice practice test');
    calls.push({ kind: writing ? 'draft' : 'check', body });
    const reply = writing ? draft(body) : check(body);
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return calls;
};
const question = (q, options, topic = 'Heaps', answer = 0) => ({ q, options, answer, topic });
const keyOf = (body, item) => body.questions.map((q) => q.options.indexOf(item[q.q]));

test('tutoring prefers the hosted model, and tidies letter labels and repeated options', async () => {
  const { generateQuestions } = await import('../src/services/peerTutor/aiService.js');
  fakeTutorLlm({
    draft: () => ({ questions: [
      question('Where is the minimum?', ['A. The root', 'B. A leaf', 'C. The middle', 'D. The end']),
      question('Repeated options', ['Same', 'same', 'Other', 'Else']),
      question('Cost of insert?', ['O(log n)', 'O(n)', 'O(1)', 'O(n log n)']),
      question('Cost of build?', ['O(n)', 'O(n log n)', 'O(1)', 'O(n^2)']),
    ] }),
    check: (body) => ({ answers: keyOf(body, { 'Where is the minimum?': 'The root', 'Cost of insert?': 'O(log n)', 'Cost of build?': 'O(n)' }) }),
  });
  setLocalLlmTransport(async () => { throw new Error('the local model must not be used while the hosted one works'); });
  const result = await generateQuestions('A heap is a complete binary tree.', ['Heaps']);
  assert.equal(result.model, 'hosted');
  assert.equal(result.source, 'llm');
  assert.equal(result.questions.length, 3);
  assert.deepEqual(result.notes, []);
  const minimum = result.questions.find((q) => q.q === 'Where is the minimum?');
  assert.equal(minimum.options[minimum.answer], 'The root', 'the key follows the shuffled options');
});

test('practice tests: loose topic names and letter answers are accepted, and skipped topics are asked for again', async () => {
  const { generateQuestions } = await import('../src/services/peerTutor/aiService.js');
  const calls = fakeTutorLlm({
    draft: (body) => (body.topics.length === 2
      ? { questions: [
        question('What order is LIFO?', ['Last in first out', 'First in first out', 'Sorted', 'Random'], 'stacks & queues', 'A'),
        question('Which is FIFO?', ['A queue', 'A stack', 'A heap', 'A tree'], 'Stacks and queues.', 'A queue'),
        question('Not a topic', ['x', 'y', 'z', 'w'], 'Cooking'),
        question('What does push do?', ['Adds to the top', 'Removes the top', 'Sorts', 'Hashes'], 'Stacks and Queues'),
      ] }
      : { questions: [question('What maps keys to buckets?', ['A hash function', 'A stack', 'A heap', 'A queue'], 'Hashing')] }),
    check: (body) => ({ answers: keyOf(body, {
      'What order is LIFO?': 'Last in first out', 'Which is FIFO?': 'A queue', 'What does push do?': 'Adds to the top', 'What maps keys to buckets?': 'A hash function',
    }) }),
  });
  const result = await generateQuestions('Stacks are LIFO, queues are FIFO. A hash function maps a key to a bucket.', ['Stacks and Queues', 'Hashing']);
  assert.deepEqual(calls.map((c) => c.kind), ['draft', 'draft', 'check']);
  assert.deepEqual(calls[1].body.topics, ['Hashing'], 'only the skipped topic is asked for again');
  assert.equal(result.questions.length, 4);
  assert.deepEqual([...new Set(result.questions.map((q) => q.topic))].sort(), ['Hashing', 'Stacks and Queues']);
  assert.ok(result.questions.every((q) => q.answer >= 0 && q.answer < q.options.length));
  assert.equal(calls[0].body.material.includes('LIFO'), true);
});

test('practice tests: questions whose answer the check disputes are removed or flagged', async () => {
  const { generateQuestions } = await import('../src/services/peerTutor/aiService.js');
  fakeTutorLlm({
    draft: () => ({ questions: [
      question('Heap root?', ['The minimum', 'The maximum', 'A leaf', 'Nothing']),
      question('Heap insert cost?', ['O(n)', 'O(log n)', 'O(1)', 'O(n^2)']), // wrong key
      question('Hash collisions?', ['Linear probing', 'Sorting', 'Pushing', 'Popping'], 'Hashing', 1), // wrong key, only Hashing question
    ] }),
    check: (body) => ({ answers: keyOf(body, { 'Heap root?': 'The minimum', 'Heap insert cost?': 'O(log n)', 'Hash collisions?': 'Linear probing' }) }),
  });
  const result = await generateQuestions('material', ['Heaps', 'Hashing']);
  assert.deepEqual(result.questions.map((q) => q.q).sort(), ['Hash collisions?', 'Heap root?']);
  assert.match(result.notes.join(' '), /1 question was removed/);
  assert.match(result.notes.join(' '), /Check the answer to "Hash collisions\?"/);
});

test('practice tests never fall back to sample questions: an unreachable AI is an error', async () => {
  const { generateQuestions } = await import('../src/services/peerTutor/aiService.js');
  setLocalLlmTransport(async () => { throw new Error('not running'); });
  fakeLlm(Object.assign(new Error('LLM returned HTTP 400: bad request'), { status: 400 }));
  await assert.rejects(generateQuestions('material', ['Heaps']), /HTTP 400/);
});

test('analysis report without the AI is written from the attempt\'s own scores', async () => {
  const { ruleReport } = await import('../src/services/peerTutor/aiService.js');
  const report = ruleReport({ Trees: 100, Hashing: 33, Heaps: 50 });
  assert.deepEqual(report.weakTopics, ['Hashing', 'Heaps']);
  assert.match(report.summary, /Hashing \(33%\), Heaps \(50%\)/);
  assert.match(report.summary, /did well in Trees \(100%\)/);
  assert.equal(report.source, 'rules');
});
