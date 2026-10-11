import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import {
  parsePreferencePayload,
  readStudentId,
} from '../src/services/studentSchedulingPreferenceService.js';

test('prevents a preferred slot day from also being selected as a desired day off', () => {
  assert.throws(
    () => parsePreferencePayload({
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
      desiredDaysOff: [{ label: 'Monday', priority: 2 }],
    }),
    { message: 'Monday cannot be both a preferred day and a desired day off.' },
  );
});

test('allows desired days off that are not preferred slot days', () => {
  const payload = parsePreferencePayload({
    preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00', priority: 1 }],
    desiredDaysOff: [{ label: 'Tuesday', priority: 2 }],
  });

  assert.equal(payload.desiredDaysOff[0].label, 'Tuesday');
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

  assert.equal(payload.preferredSlots.length, 0);
  assert.equal(payload.preferredGroups[0].label, 'Group A');
});

test('allows items in the same preference box to share one priority', () => {
  const payload = parsePreferencePayload({
    preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00', priority: 1 }],
    preferredGroups: [{ label: 'Group A', priority: 1 }],
    desiredDaysOff: [{ label: 'Tuesday', priority: 1 }],
    notes: 'Prefer a morning schedule',
    notesPriority: 1,
  });

  assert.equal(payload.preferredSlots[0].priority, payload.preferredGroups[0].priority);
  assert.equal(payload.desiredDaysOff[0].priority, payload.notesPriority);
});

test('uses the authenticated user instead of a student ID from the request body', () => {
  assert.throws(
    () => readStudentId({ body: { studentId: '64f000000000000000000001' }, user: {} }),
    { message: 'Could not identify the logged-in user. Please sign in again.' },
  );
});

test('parses and validates the notes priority', () => {
  const payload = parsePreferencePayload({
    preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
    notes: 'Prefer a morning schedule',
    notesPriority: 3,
  });

  assert.equal(payload.notesPriority, 3);
  assert.throws(
    () => parsePreferencePayload({
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
      notesPriority: 0,
    }),
    { message: 'Notes priority must be a positive number.' },
  );
});

test('student scheduling preferences endpoint reports a database error when disconnected', async () => {
  const response = await request(app)
    .post('/api/student-scheduling-preferences')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advising-student' })}`)
    .send({
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
    });

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('student scheduling preferences list reports a database error when disconnected', async () => {
  const response = await request(app)
    .get('/api/student-scheduling-preferences')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advising-student' })}`);

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisors cannot submit student scheduling preferences', async () => {
  const response = await request(app)
    .post('/api/student-scheduling-preferences')
    .set('Authorization', `Bearer ${createMockToken({ id: '64f000000000000000000001', role: 'advisor' })}`)
    .send({
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});
