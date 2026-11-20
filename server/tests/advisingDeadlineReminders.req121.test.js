import test from 'node:test';
import assert from 'node:assert/strict';
import AcademicTerm from '../src/models/AcademicTerm.js';
import AdvisingDeadlineReminder from '../src/models/AdvisingDeadlineReminder.js';
import Notification from '../src/models/Notification.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import { checkAdvisingDeadlineReminders } from '../src/services/advisingDeadlineReminderService.js';

test('Req 121: reminders dispatch in the 48-hour window and deduplicate by term, recipient, and window', async () => {
  const originals = {
    termFind: AcademicTerm.find,
    profileFind: StudentProfile.find,
    userFind: User.find,
    reminderCreate: AdvisingDeadlineReminder.create,
    reminderDelete: AdvisingDeadlineReminder.deleteOne,
    notificationCreate: Notification.create,
  };
  const now = new Date('2026-10-10T00:00:00.000Z');
  const termId = '64f0000000000000000000a1';
  const advisorId = '64f0000000000000000000a2';
  const coordinatorId = '64f0000000000000000000a3';
  const sentKeys = new Set();
  const notifications = [];
  const profileChain = {
    populate: () => profileChain,
    lean: async () => [{
      studentId: '52-10001',
      workflowStatus: 'Ready to Process',
      user: { fullName: 'Hana Student', role: 'advising-student' },
      advisor: { _id: advisorId, role: 'advisor', accountStatus: 'active', advisingStatus: 'active' },
    }],
  };
  AcademicTerm.find = () => ({
    select: () => ({
      lean: async () => [{
        _id: termId,
        academicYear: '2026/2027',
        season: 'Fall',
        dates: { advisingDeadline: new Date(now.getTime() + 30 * 60 * 60 * 1000) },
      }],
    }),
  });
  StudentProfile.find = () => profileChain;
  User.find = () => ({ select: () => ({ lean: async () => [{ _id: coordinatorId }] }) });
  AdvisingDeadlineReminder.create = async ({ term, recipient, reminderWindow }) => {
    const key = `${term}:${recipient}:${reminderWindow}`;
    if (sentKeys.has(key)) {
      const error = new Error('duplicate reminder');
      error.code = 11000;
      throw error;
    }
    sentKeys.add(key);
    return {};
  };
  AdvisingDeadlineReminder.deleteOne = async () => ({ deletedCount: 1 });
  Notification.create = async (document) => {
    notifications.push(document);
    return document;
  };

  try {
    const first = await checkAdvisingDeadlineReminders(now);
    const second = await checkAdvisingDeadlineReminders(now);

    assert.deepEqual(first, { termsChecked: 1, notificationsCreated: 2 });
    assert.deepEqual(second, { termsChecked: 1, notificationsCreated: 0 });
    assert.equal(notifications.length, 2);
    assert.ok(notifications.every((item) => item.metadata.reminderWindow === '48h'));
    assert.ok(notifications.some((item) => String(item.recipient) === advisorId));
    assert.ok(notifications.some((item) => String(item.recipient) === coordinatorId));
  } finally {
    AcademicTerm.find = originals.termFind;
    StudentProfile.find = originals.profileFind;
    User.find = originals.userFind;
    AdvisingDeadlineReminder.create = originals.reminderCreate;
    AdvisingDeadlineReminder.deleteOne = originals.reminderDelete;
    Notification.create = originals.notificationCreate;
  }
});
