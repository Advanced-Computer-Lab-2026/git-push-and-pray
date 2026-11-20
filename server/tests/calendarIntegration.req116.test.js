import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import {
  decryptCalendarTokens,
  encryptCalendarTokens,
} from '../src/services/calendarProviderService.js';
import {
  buildRecurringEvents,
  findCurrentProcessedSchedule,
  googleEventPayload,
  microsoftEventPayload,
} from '../src/services/calendarSyncService.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import { AppError } from '../src/utils/AppError.js';

const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const SCHEDULE = {
  _id: '64f0000000000000000000e1',
  courses: [
    {
      courseCode: 'CSEN 501',
      courseName: 'Software Engineering',
      slots: [
        {
          type: 'lecture',
          groupNumber: 'L1',
          day: 'Saturday',
          startTime: '08:30',
          endTime: '10:00',
          room: 'B1.101',
          instructor: 'Dr. Example',
        },
        {
          type: 'lab',
          groupNumber: 'G2',
          day: 'Wednesday',
          startTime: '10:00',
          endTime: '12:00',
          room: 'Lab 2',
          instructor: '',
        },
      ],
    },
  ],
};
const TERM = {
  dates: {
    teachingStart: new Date('2027-03-19T22:00:00.000Z'),
    teachingEnd: new Date('2027-04-03T22:00:00.000Z'),
  },
};

test('Req 116: recurring events include complete course details and stay within the teaching period', () => {
  const events = buildRecurringEvents(SCHEDULE, TERM);
  assert.equal(events.length, 2);

  const lecture = events.find((event) => event.slotType === 'lecture');
  assert.equal(lecture.startDate, '2027-03-20');
  assert.equal(lecture.lastOccurrenceDate, '2027-04-03');
  assert.equal(lecture.occurrenceCount, 3);
  assert.equal(lecture.room, 'B1.101');
  assert.equal(lecture.instructor, 'Dr. Example');

  const google = googleEventPayload(lecture);
  assert.equal(google.start.timeZone, 'Africa/Cairo');
  assert.equal(google.location, 'B1.101');
  assert.match(google.description, /Course: CSEN 501 - Software Engineering/);
  assert.match(google.description, /Slot type: Lecture/);
  assert.match(google.description, /Instructor: Dr\. Example/);
  assert.match(google.recurrence[0], /BYDAY=SA;COUNT=3/);

  const outlook = microsoftEventPayload(lecture);
  assert.equal(outlook.start.timeZone, 'Egypt Standard Time');
  assert.equal(outlook.recurrence.range.endDate, '2027-04-03');
  assert.deepEqual(outlook.recurrence.pattern.daysOfWeek, ['saturday']);
  assert.equal(outlook.location.displayName, 'B1.101');
});

test('Req 116: repeated sync inputs retain provider-stable event identifiers', () => {
  const first = buildRecurringEvents(SCHEDULE, TERM);
  const second = buildRecurringEvents(SCHEDULE, TERM);
  assert.deepEqual(first.map((event) => event.key), second.map((event) => event.key));
  assert.equal(googleEventPayload(first[0], { includeId: true }).id, googleEventPayload(second[0], { includeId: true }).id);
  assert.equal(microsoftEventPayload(first[0]).transactionId, microsoftEventPayload(second[0]).transactionId);
});

test('Req 116: token envelopes encrypt OAuth credentials and detect tampering or the wrong key', () => {
  const tokens = { accessToken: 'access-secret', refreshToken: 'refresh-secret' };
  const encrypted = encryptCalendarTokens(tokens, ENCRYPTION_KEY);
  assert.equal(encrypted.includes(tokens.accessToken), false);
  assert.deepEqual(decryptCalendarTokens(encrypted, ENCRYPTION_KEY), tokens);
  assert.throws(() => decryptCalendarTokens(encrypted, Buffer.alloc(32, 8).toString('base64')));
});

test('Req 116: malformed slots and missing teaching dates are rejected', () => {
  assert.throws(
    () => buildRecurringEvents(
      { ...SCHEDULE, courses: [{ ...SCHEDULE.courses[0], slots: [{ ...SCHEDULE.courses[0].slots[0], endTime: '08:00' }] }] },
      TERM,
    ),
    /invalid start or end times/,
  );
  assert.throws(() => buildRecurringEvents(SCHEDULE, { dates: {} }), /missing teaching start or end dates/);
});

test('Req 116: schedule selection requires a processed schedule in the current Cairo teaching term', async () => {
  const originalScheduleFind = StudentSchedule.find;
  const originalTermFind = AcademicTerm.find;
  const selectedSchedule = {
    _id: '64f0000000000000000000e1',
    termId: '64f0000000000000000000e2',
    status: 'Processed',
  };
  const term = {
    _id: '64f0000000000000000000e2',
    dates: {
      teachingStart: new Date('2027-03-19T22:00:00.000Z'),
      teachingEnd: new Date('2027-03-20T22:00:00.000Z'),
    },
  };
  const chain = (result) => {
    const query = {
      sort: () => query,
      lean: async () => result,
    };
    return query;
  };

  StudentSchedule.find = (filter) => {
    assert.deepEqual(filter, { student: 'student-id', status: 'Processed' });
    return chain([selectedSchedule]);
  };
  AcademicTerm.find = () => chain([term]);
  try {
    const result = await findCurrentProcessedSchedule(
      'student-id',
      new Date('2027-03-19T22:30:00.000Z'),
    );
    assert.equal(result.schedule, selectedSchedule);
    assert.equal(result.term, term);

    StudentSchedule.find = () => chain([]);
    await assert.rejects(
      findCurrentProcessedSchedule('student-id'),
      (error) => error instanceof AppError && error.statusCode === 409,
    );
  } finally {
    StudentSchedule.find = originalScheduleFind;
    AcademicTerm.find = originalTermFind;
  }
});

test('Req 116: connection and sync endpoints require an authenticated student', async () => {
  const connect = await request(app).get('/api/calendar-integrations/providers/google/connect');
  const sync = await request(app).post('/api/calendar-integrations/providers/microsoft/sync');
  const connections = await request(app).get('/api/calendar-integrations/me');
  assert.equal(connect.status, 401);
  assert.equal(sync.status, 401);
  assert.equal(connections.status, 401);

  const advisorConnect = await request(app)
    .get('/api/calendar-integrations/providers/google/connect')
    .set('x-role', 'advisor');
  assert.equal(advisorConnect.status, 403);
});

test('Req 116: OAuth callback rejects missing state/cookie binding without accessing a database', async () => {
  const response = await request(app)
    .get('/api/calendar-integrations/providers/google/callback')
    .query({ state: 'attacker-state', code: 'authorization-code' });
  assert.equal(response.status, 400);
  assert.match(response.body.message, /state is invalid or missing/);
});
