import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Notification from '../src/models/Notification.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import GraduationPlan from '../src/models/GraduationPlan.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';
import { NOTIFICATION_EVENT_TYPES } from '../src/constants/notificationEvents.js';
import {
  dispatchAdvisorNotification,
  dispatchStudentNotification,
} from '../src/services/notificationService.js';

const STUDENT_ID = '64f000000000000000000001';
const RESOURCE_ID = '64f000000000000000000002';

const query = (value) => ({
  select() { return this; },
  lean: async () => value,
});

async function withMocks(models, run) {
  const originals = new Map();
  for (const [model, methods] of models) {
    originals.set(model, Object.fromEntries(Object.keys(methods).map((key) => [key, model[key]])));
    Object.assign(model, methods);
  }
  try {
    return await run();
  } finally {
    for (const [model] of models) Object.assign(model, originals.get(model));
  }
}

test('Req 117: swap events are limited to a normal student’s own schedule', async () => {
  let scheduleFilter;
  let saved;
  await withMocks([
    [User, { findById: () => query({ role: 'normal-student' }) }],
    [StudentSchedule, {
      exists: async (filter) => {
        scheduleFilter = filter;
        return { _id: RESOURCE_ID };
      },
    }],
    [Notification, { create: async (document) => { saved = document; return document; } }],
  ], async () => {
    await dispatchStudentNotification({
      eventType: NOTIFICATION_EVENT_TYPES.SWAP_OPENED,
      recipientId: STUDENT_ID,
      resourceId: RESOURCE_ID,
    });
  });

  assert.deepEqual(scheduleFilter, { _id: RESOURCE_ID, student: STUDENT_ID });
  assert.equal(saved.category, 'schedule');
  assert.equal(saved.link, `/swap-groups?scheduleId=${RESOURCE_ID}`);
});

test('Req 117: dispatches typed schedule notifications only to the owning advising student', async () => {
  let saved;
  let scheduleFilter;
  await withMocks([
    [User, { findById: () => query({ role: 'advising-student' }) }],
    [StudentProfile, { findOne: () => query({ _id: '64f000000000000000000003' }) }],
    [Schedule, {
      exists: async (filter) => {
        scheduleFilter = filter;
        return { _id: RESOURCE_ID };
      },
    }],
    [Notification, { create: async (document) => { saved = document; return document; } }],
  ], async () => {
    await dispatchStudentNotification({
      eventType: NOTIFICATION_EVENT_TYPES.SCHEDULE_READY_FOR_REVIEW,
      recipientId: STUDENT_ID,
      resourceId: RESOURCE_ID,
    });
  });

  test('Req 117: dispatches rejected graduation-plan notifications to the owning Advisor', async () => {
    let planFilter;
    let saved;
    await withMocks([
      [User, { findById: () => query({ role: 'advisor' }) }],
      [GraduationPlan, {
        exists: async (filter) => {
          planFilter = filter;
          return { _id: RESOURCE_ID };
        },
      }],
      [Notification, { create: async (document) => { saved = document; return document; } }],
    ], async () => {
      await dispatchAdvisorNotification({
        eventType: NOTIFICATION_EVENT_TYPES.ADVISOR_GRADUATION_PLAN_REJECTED,
        recipientId: STUDENT_ID,
        resourceId: RESOURCE_ID,
      });
    });

    assert.deepEqual(planFilter, { _id: RESOURCE_ID, advisor: STUDENT_ID });
    assert.equal(saved.recipient, STUDENT_ID);
    assert.equal(saved.eventType, NOTIFICATION_EVENT_TYPES.ADVISOR_GRADUATION_PLAN_REJECTED);
    assert.equal(saved.link, `/graduation?planId=${RESOURCE_ID}`);
  });

  assert.deepEqual(scheduleFilter, {
    _id: RESOURCE_ID,
    student: '64f000000000000000000003',
  });
  assert.equal(saved.recipient, STUDENT_ID);
  assert.equal(saved.eventType, NOTIFICATION_EVENT_TYPES.SCHEDULE_READY_FOR_REVIEW);
  assert.equal(saved.category, 'advising');
  assert.equal(saved.link, `/my-schedule?scheduleId=${RESOURCE_ID}`);
});

test('Req 117: refuses notifications for a different student type', async () => {
  let created = false;
  await withMocks([
    [User, { findById: () => query({ role: 'normal-student' }) }],
    [Notification, { create: async () => { created = true; } }],
  ], async () => {
    await assert.rejects(
      dispatchStudentNotification({
        eventType: NOTIFICATION_EVENT_TYPES.SCHEDULE_PROCESSED,
        recipientId: STUDENT_ID,
        resourceId: RESOURCE_ID,
      }),
      { statusCode: 403 },
    );
  });
  assert.equal(created, false);
});

test('Req 117: verifies an extra-hours request belongs to its recipient before dispatch', async () => {
  let requestFilter;
  let created = false;
  await withMocks([
    [User, { findById: () => query({ role: 'advising-student' }) }],
    [ExtraHoursRequest, {
      exists: async (filter) => {
        requestFilter = filter;
        return null;
      },
    }],
    [Notification, { create: async () => { created = true; } }],
  ], async () => {
    await assert.rejects(
      dispatchStudentNotification({
        eventType: NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_SUCCEEDED,
        recipientId: STUDENT_ID,
        resourceId: RESOURCE_ID,
      }),
      { statusCode: 404 },
    );
  });

  assert.deepEqual(requestFilter, { _id: RESOURCE_ID, student: STUDENT_ID });
  assert.equal(created, false);
});

test('Req 117: Notification schema accepts event types and rejects unknown types', () => {
  const valid = new Notification({
    recipient: new mongoose.Types.ObjectId(STUDENT_ID),
    title: 'Schedule processed',
    message: 'Your schedule is ready.',
    eventType: NOTIFICATION_EVENT_TYPES.SCHEDULE_PROCESSED,
  });
  assert.equal(valid.validateSync(), undefined);

  const invalid = new Notification({
    recipient: new mongoose.Types.ObjectId(STUDENT_ID),
    title: 'Unknown event',
    message: 'This is not a supported event.',
    eventType: 'unrecognized_event',
  });
  assert.equal(invalid.validateSync().errors.eventType.kind, 'enum');
});
