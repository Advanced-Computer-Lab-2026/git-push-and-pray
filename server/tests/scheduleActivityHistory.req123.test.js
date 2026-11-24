import test from 'node:test';
import assert from 'node:assert/strict';
import ScheduleActivityHistory from '../src/models/ScheduleActivityHistory.js';
import User from '../src/models/User.js';
import {
  listRecordedScheduleHistory as listScheduleActivityHistory,
  recordScheduleActivity,
} from '../src/services/scheduleActivityHistoryService.js';

test('Req 123: processing history records immutable schedule, student, staff, and version details', async () => {
  const originals = { findById: User.findById, create: ScheduleActivityHistory.create };
  let created;
  User.findById = () => ({
    select: () => ({ lean: async () => ({ _id: 'staff-id', fullName: 'Mona Advisor', email: 'mona@guc.edu.eg', role: 'advisor' }) }),
  });
  ScheduleActivityHistory.create = async (document) => {
    created = document;
    return document;
  };
  try {
    await recordScheduleActivity({
      target: {
        profile: { _id: 'profile-id', studentId: '52-10001' },
        user: { fullName: 'Hana Student' },
      },
      schedule: { _id: 'schedule-id', term: 'term-id', activityVersion: 3 },
      action: 'Processed',
      actorId: '64f0000000000000000000a1',
    });

    assert.equal(created.studentId, '52-10001');
    assert.equal(created.action, 'Processed');
    assert.equal(created.scheduleVersion, 3);
    assert.equal(created.staffRole, 'Advisor');
    assert.equal(created.reopeningReason, null);
    assert.ok(created.timestamp instanceof Date);
  } finally {
    User.findById = originals.findById;
    ScheduleActivityHistory.create = originals.create;
  }
});

test('Req 123: reopening history requires a reason', async () => {
  await assert.rejects(
    recordScheduleActivity({
      target: { profile: { _id: 'profile-id' }, user: { fullName: 'Hana Student' } },
      schedule: { _id: 'schedule-id', term: 'term-id', activityVersion: 2 },
      action: 'Reopened',
      actorId: '64f0000000000000000000a1',
    }),
    { statusCode: 400, message: 'A reopening reason is required in schedule history.' },
  );
});

test('Req 123: global history validates filters and applies escaped search/date bounds', async () => {
  const original = ScheduleActivityHistory.find;
  let queryFilter;
  const chain = {
    sort: () => chain,
    lean: async () => [],
  };
  ScheduleActivityHistory.find = (filter) => {
    queryFilter = filter;
    return chain;
  };
  try {
    const result = await listScheduleActivityHistory({
      action: 'Reopened',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      search: 'Hana (Student)',
    });
    assert.equal(result.total, 0);
    assert.equal(queryFilter.action, 'Reopened');
    assert.ok(queryFilter.timestamp.$gte instanceof Date);
    assert.ok(queryFilter.timestamp.$lte instanceof Date);
    assert.equal(queryFilter.$or[1].studentName.source, 'Hana \\(Student\\)');
    await assert.rejects(listScheduleActivityHistory({ action: 'Draft' }), { statusCode: 400 });
  } finally {
    ScheduleActivityHistory.find = original;
  }
});
