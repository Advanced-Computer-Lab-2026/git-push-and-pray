import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { parsePreferencePayload } from '../src/services/submit_update_advisor_sch_prefService.js';

test('prevents a preferred slot day from also being selected as a desired day off', () => {
  assert.throws(
    () => parsePreferencePayload({
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
      desiredDaysOff: [{ label: 'Monday', priority: 1 }],
    }),
    { message: 'Monday cannot be both a preferred day and a desired day off.' },
  );
});

test('allows desired days off that are not preferred slot days', () => {
  const payload = parsePreferencePayload({
    preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
    desiredDaysOff: [{ label: 'Tuesday', priority: 1 }],
  });

  assert.equal(payload.desiredDaysOff[0].label, 'Tuesday');
});

test('advisor scheduling preferences endpoint reports a database error when disconnected', async () => {
  const response = await request(app)
    .post('/api/submit_update_advisor_sch_pref')
    .send({
      advisorId: '64f000000000000000000001',
      preferredSlots: [{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '11:00' }],
    });

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisor scheduling preferences alias endpoint reports a database error when disconnected', async () => {
  const response = await request(app)
    .get('/api/advisor-scheduling-preferences?advisorId=64f000000000000000000001');

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('advisor route scheduling preferences alias reports a database error when disconnected', async () => {
  const response = await request(app)
    .get('/api/advisors/scheduling-preferences?advisorId=64f000000000000000000001');

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});
