import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import {
  parsePreferencePayload,
  readStudentId,
} from '../src/services/studentSchedulingPreferenceService.js';

const morning = { start: '09:00', end: '11:00' };

test('prevents a preferred day from also being selected as a desired day off', () => {
  assert.throws(
    () => parsePreferencePayload({
      preferences: [
        { priority: 1, preferredDays: ['Monday'], preferredTimeRanges: [morning] },
        { priority: 2, desiredDaysOff: ['Monday'] },
      ],
    }),
    { message: 'Monday cannot be both a preferred day and a desired day off.' },
  );
});

test('allows desired days off that are not preferred days', () => {
  const preferences = parsePreferencePayload({
    preferences: [
      { priority: 1, preferredDays: ['Monday'], preferredTimeRanges: [morning] },
      { priority: 2, desiredDaysOff: ['Tuesday'] },
    ],
  });

  assert.deepEqual(preferences[1].desiredDaysOff, ['Tuesday']);
});

test('rejects Friday as a preferred day or desired day off', () => {
  assert.throws(
    () => parsePreferencePayload({
      preferredSlots: [{ dayOfWeek: 'Friday', startTime: '09:00', endTime: '11:00' }],
    }),
    { message: 'Preferred slots require a valid weekday.' },
  );
  assert.throws(
    () => parsePreferencePayload({
      desiredDaysOff: [{ label: 'Friday' }],
    }),
    { message: 'Invalid day-off entry: Friday.' },
  );
});

test('allows non-time preferences without requiring a preferred slot', () => {
  const payload = parsePreferencePayload({
    preferredGroups: [{ label: 'Group A', priority: 1 }],
  });

  assert.equal(preference.preferredDays.length, 0);
  assert.deepEqual(preference.preferredGroups, ['Group A']);
});

test('keeps preferred and avoided choices of one priority together', () => {
  const [preference] = parsePreferencePayload({
    preferences: [{
      priority: 1,
      preferredDays: ['Monday'],
      avoidedDays: ['Thursday'],
      preferredTimeRanges: [morning],
      avoidedTimeRanges: [{ start: '16:00', end: '18:00' }],
      preferredGroups: ['Group A'],
      desiredDaysOff: ['Tuesday'],
      note: 'Prefer a morning schedule',
    }],
  });

  assert.deepEqual(preference.avoidedDays, ['Thursday']);
  assert.deepEqual(preference.avoidedTimeRanges, [{ start: '16:00', end: '18:00' }]);
  assert.equal(preference.note, 'Prefer a morning schedule');
});

test('orders preferences by priority and renumbers them from 1', () => {
  const preferences = parsePreferencePayload({
    preferences: [
      { priority: 5, desiredDaysOff: ['Sunday'] },
      { priority: 2, preferredGroups: ['T3'] },
    ],
  });

  assert.deepEqual(preferences.map(({ priority }) => priority), [1, 2]);
  assert.deepEqual(preferences[0].preferredGroups, ['T3']);
});

test('rejects duplicate priorities, conflicting days and invalid time ranges', () => {
  assert.throws(
    () => parsePreferencePayload({
      preferences: [{ priority: 1, note: 'a' }, { priority: 1, note: 'b' }],
    }),
    { message: 'Each preference must have a different priority.' },
  );
  assert.throws(
    () => parsePreferencePayload({
      preferences: [{ preferredDays: ['Monday'], avoidedDays: ['Monday'] }],
    }),
    { message: 'Priority 1: Monday cannot be both preferred and avoided.' },
  );
  assert.throws(
    () => parsePreferencePayload({
      preferences: [{ preferredTimeRanges: [{ start: '11:00', end: '09:00' }] }],
    }),
    /start time before its end time/,
  );
  assert.throws(() => parsePreferencePayload({ preferences: [] }), {
    message: 'Add at least one scheduling preference before saving.',
  });
});

test('uses the authenticated user instead of a student ID from the request body', () => {
  assert.throws(
    () => readStudentId({ body: { studentId: '64f000000000000000000001' }, user: {} }),
    { message: 'Could not identify the logged-in user. Please sign in again.' },
  );
});

test('student scheduling preferences endpoint reports a database error when disconnected', async () => {
  const response = await request(app)
    .post('/api/student-scheduling-preferences')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advising-student' })}`)
    .send({
      termId: '64f000000000000000000002',
      preferences: [{ priority: 1, preferredDays: ['Monday'], preferredTimeRanges: [morning] }],
    });

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('student scheduling preferences read reports a database error when disconnected', async () => {
  const response = await request(app)
    .get('/api/student-scheduling-preferences?termId=64f000000000000000000002')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advising-student' })}`);

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisors cannot submit student scheduling preferences', async () => {
  const response = await request(app)
    .post('/api/student-scheduling-preferences')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advisor' })}`)
    .send({ preferences: [{ preferredDays: ['Monday'] }] });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('requires authentication', async () => {
  const response = await request(app).get('/api/student-scheduling-preferences');
  assert.equal(response.status, 401);
});
