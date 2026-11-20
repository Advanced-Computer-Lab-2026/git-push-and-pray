import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Notification from '../src/models/Notification.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import {
  COORDINATOR_REQUEST_EVENTS,
  notifyCoordinatorsOfRequest,
} from '../src/services/coordinatorNotificationService.js';

const STUDENT_PROFILE_ID = new mongoose.Types.ObjectId('64f0000000000000000000b1');
const STUDENT_USER_ID = new mongoose.Types.ObjectId('64f0000000000000000000c1');
const ADVISOR_ID = new mongoose.Types.ObjectId('64f0000000000000000000a1');
const COORDINATOR_ID = new mongoose.Types.ObjectId('64f0000000000000000000a2');

test('Req 120: coordinator requests notify active Coordinators with scoped student and request metadata', async () => {
  const originals = {
    profileFindById: StudentProfile.findById,
    userFind: User.find,
    userFindById: User.findById,
    insertMany: Notification.insertMany,
  };
  const documents = [];
  const profileChain = {
    select: () => profileChain,
    populate: () => profileChain,
    lean: async () => ({
      _id: STUDENT_PROFILE_ID,
      studentId: '52-10001',
      user: { _id: STUDENT_USER_ID, fullName: 'Hana Student', role: 'advising-student' },
    }),
  };
  StudentProfile.findById = () => profileChain;
  User.find = (filter) => {
    assert.deepEqual(filter, { role: 'coordinator', accountStatus: 'active' });
    return { select: () => ({ lean: async () => [{ _id: COORDINATOR_ID }] }) };
  };
  User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: 'Mona Advisor' }) }) });
  Notification.insertMany = async (rows) => {
    documents.push(...rows);
    return rows;
  };

  try {
    await notifyCoordinatorsOfRequest({
      eventType: COORDINATOR_REQUEST_EVENTS.EXTRA_HOURS_SUBMITTED,
      title: 'Extra-hours request',
      requestType: 'Extra-hours request',
      requestId: '64f0000000000000000000d1',
      studentProfileId: STUDENT_PROFILE_ID,
      advisorId: ADVISOR_ID,
      link: '/extra-hours-history',
    });

    assert.equal(documents.length, 1);
    assert.equal(String(documents[0].recipient), String(COORDINATOR_ID));
    assert.equal(documents[0].eventType, 'coordinator_extra_hours_submitted');
    assert.match(documents[0].message, /Hana Student \(52-10001\)/);
    assert.equal(documents[0].metadata.advisorName, 'Mona Advisor');
    assert.equal(documents[0].metadata.requestId, '64f0000000000000000000d1');
    assert.equal(documents[0].link, '/extra-hours-history');
  } finally {
    StudentProfile.findById = originals.profileFindById;
    User.find = originals.userFind;
    User.findById = originals.userFindById;
    Notification.insertMany = originals.insertMany;
  }
});
