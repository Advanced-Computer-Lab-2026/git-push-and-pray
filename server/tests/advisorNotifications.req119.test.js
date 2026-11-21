import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Notification from '../src/models/Notification.js';
import StudentProfile from '../src/models/StudentProfile.js';
import {
  notifyAdvisorStudentAssigned,
  notifyCurrentAdvisorOfSlotChange,
} from '../src/services/notificationEventService.js';

const ADVISOR_ID = new mongoose.Types.ObjectId('64f0000000000000000000a1');
const STUDENT_PROFILE_ID = new mongoose.Types.ObjectId('64f0000000000000000000b1');
const STUDENT_USER_ID = new mongoose.Types.ObjectId('64f0000000000000000000c1');

async function withNotificationMock(run) {
  const original = Notification.create;
  const documents = [];
  Notification.create = async (document) => {
    documents.push(document);
    return document;
  };
  try {
    return await run(documents);
  } finally {
    Notification.create = original;
  }
}

test('Req 119: assignment notifications are linked to the assigned advisor and student profile', async () => {
  await withNotificationMock(async (documents) => {
    await notifyAdvisorStudentAssigned({
      advisorId: ADVISOR_ID,
      studentProfileId: STUDENT_PROFILE_ID,
      studentId: '52-10001',
      studentName: 'Hana Student',
      userId: STUDENT_USER_ID,
    });

    assert.equal(documents.length, 1);
    assert.equal(String(documents[0].recipient), String(ADVISOR_ID));
    assert.equal(documents[0].eventType, 'advisor_student_assigned');
    assert.equal(documents[0].metadata.studentProfileId, String(STUDENT_PROFILE_ID));
    assert.equal(documents[0].link, `/advisor/students/${STUDENT_USER_ID}`);
  });
});

test('Req 119: slot-change notifications resolve the current advisor and include the request link metadata', async () => {
  const original = StudentProfile.findById;
  const assignedStudent = {
    _id: STUDENT_PROFILE_ID,
    studentId: '52-10001',
    user: { _id: STUDENT_USER_ID, fullName: 'Hana Student', role: 'advising-student' },
    advisor: {
      _id: ADVISOR_ID,
      role: 'advisor',
      accountStatus: 'active',
      advisingStatus: 'active',
    },
  };
  const chain = {
    select: () => chain,
    populate: () => chain,
    lean: async () => assignedStudent,
  };
  StudentProfile.findById = () => chain;

  try {
    await withNotificationMock(async (documents) => {
      await notifyCurrentAdvisorOfSlotChange({
        studentProfileId: STUDENT_PROFILE_ID,
        requestId: '64f0000000000000000000d1',
        action: 'withdrawn',
      });

      assert.equal(documents.length, 1);
      assert.equal(String(documents[0].recipient), String(ADVISOR_ID));
      assert.equal(documents[0].eventType, 'advisor_slot_change_withdrawn');
      assert.equal(documents[0].metadata.requestId, '64f0000000000000000000d1');
      assert.equal(documents[0].link, `/advisor/students/${STUDENT_USER_ID}`);
    });
  } finally {
    StudentProfile.findById = original;
  }
});

test('Req 119: normal-student profiles never notify an advisor about slot changes', async () => {
  const original = StudentProfile.findById;
  const chain = {
    select: () => chain,
    populate: () => chain,
    lean: async () => ({
      user: { _id: STUDENT_USER_ID, fullName: 'Normal Student', role: 'normal-student' },
      advisor: { _id: ADVISOR_ID, role: 'advisor', accountStatus: 'active', advisingStatus: 'active' },
    }),
  };
  StudentProfile.findById = () => chain;

  try {
    await withNotificationMock(async (documents) => {
      const result = await notifyCurrentAdvisorOfSlotChange({
        studentProfileId: STUDENT_PROFILE_ID,
        requestId: '64f0000000000000000000d1',
        action: 'submitted',
      });
      assert.equal(result, null);
      assert.equal(documents.length, 0);
    });
  } finally {
    StudentProfile.findById = original;
  }
});
