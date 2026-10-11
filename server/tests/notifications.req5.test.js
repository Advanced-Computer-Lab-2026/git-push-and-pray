// Req 5: mark-as-read handlers persist the state and only touch the caller's notifications.
// Controller tests use mocked models (no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import Notification from '../src/models/Notification.js';
import { markAllNotificationsRead, setNotificationReadStatus } from '../src/controllers/notificationController.js';

const OWNER = '64f0000000000000000000c1';
const NOTE_ID = '64f0000000000000000000d1';

const response = () => ({
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

async function withMocks(mocks, run) {
  const originals = Object.fromEntries(Object.keys(mocks).map((key) => [key, Notification[key]]));
  Object.assign(Notification, mocks);
  try {
    return await run();
  } finally {
    Object.assign(Notification, originals);
  }
}

test('Req 5: marking one notification read saves isRead + readAt and returns the fresh unread count', async () => {
  let saved = false;
  let countFilter;
  const note = { recipient: { toString: () => OWNER }, isRead: false, readAt: null, save: async () => { saved = true; } };
  const res = response();
  await withMocks({
    findById: async () => note,
    countDocuments: async (filter) => { countFilter = filter; return 2; },
  }, () => setNotificationReadStatus({ params: { id: NOTE_ID }, body: { isRead: true }, user: { _id: OWNER } }, res, assert.fail));

  assert.equal(res.statusCode, 200);
  assert.equal(saved, true);
  assert.equal(note.isRead, true);
  assert.ok(note.readAt instanceof Date);
  assert.equal(res.body.unreadCount, 2);
  assert.deepEqual(countFilter, { recipient: OWNER, isRead: false });
});

test('Req 5: a user cannot mark another user\'s notification', async () => {
  let saved = false;
  const note = { recipient: { toString: () => '64f0000000000000000000ff' }, isRead: false, save: async () => { saved = true; } };
  const res = response();
  await withMocks({ findById: async () => note }, () =>
    setNotificationReadStatus({ params: { id: NOTE_ID }, body: { isRead: true }, user: { _id: OWNER } }, res, assert.fail));

  assert.equal(res.statusCode, 403);
  assert.equal(saved, false);
});

test('Req 5: mark all as read only updates the caller\'s unread notifications', async () => {
  let call;
  const res = response();
  await withMocks({ updateMany: async (filter, update) => { call = { filter, update }; return { modifiedCount: 4 }; } }, () =>
    markAllNotificationsRead({ user: { _id: OWNER } }, res, assert.fail));

  assert.equal(res.statusCode, 200);
  assert.deepEqual(call.filter, { recipient: OWNER, isRead: false });
  assert.equal(call.update.$set.isRead, true);
  assert.ok(call.update.$set.readAt instanceof Date);
  assert.deepEqual({ modifiedCount: res.body.modifiedCount, unreadCount: res.body.unreadCount }, { modifiedCount: 4, unreadCount: 0 });
});
