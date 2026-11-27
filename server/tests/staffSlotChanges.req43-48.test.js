import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { ROLES } from '../src/constants/roles.js';
import { decideSlotChange, reviewSlotChange } from '../src/services/staffSlotChangeService.js';

const id = () => new mongoose.Types.ObjectId();
const dbName = `guc_test_staff_slot_changes_${Date.now()}_${process.pid}`;
const term = id();
const advisor = { id: id(), role: ROLES.ADVISOR };
const otherAdvisor = { id: id(), role: ROLES.ADVISOR };
const coordinator = { id: id(), role: ROLES.COORDINATOR };
const course = id();
const otherCourse = id();
const offering = id();
const otherOffering = id();
const makeSlot = (groupNumber, day, capacity, assignedStudentsCount) => ({
  _id: id(), componentType: 'lecture', groupNumber, day, startTime: '08:30', endTime: '10:00',
  location: 'H1', capacity, assignedStudentsCount,
});
const original = makeSlot('1', 'Monday', 4, 2);
const lastSeat = makeSlot('2', 'Tuesday', 1, 0);
const clash = makeSlot('3', 'Wednesday', 4, 0);
const full = makeSlot('4', 'Thursday', 4, 4);
const otherSlot = makeSlot('1', 'Wednesday', 4, 2);
const copySlot = (slot) => ({
  type: slot.componentType, groupNumber: slot.groupNumber, day: slot.day,
  startTime: slot.startTime, endTime: slot.endTime, room: slot.location,
});
const learners = [];
const collection = (name) => mongoose.connection.db.collection(name);
const readOffering = () => collection('courseofferings').findOne({ _id: offering });

before(async () => {
  if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName, serverSelectionTimeoutMS: 10000 });
  await collection('users').insertMany([advisor, coordinator].map((viewer) => ({
    _id: viewer.id, role: viewer.role, fullName: viewer.role,
  })));
  await collection('courses').insertMany([
    { _id: course, code: 'CSEN 101' },
    { _id: otherCourse, code: 'MATH 101' },
  ]);
  await collection('courseofferings').insertMany([
    { _id: offering, course, term, published: true, slots: [original, lastSeat, clash, full] },
    { _id: otherOffering, course: otherCourse, term, published: true, slots: [otherSlot] },
  ]);
  for (const studentId of ['51-10001', '51-10002']) {
    const student = id();
    const profile = id();
    const schedule = id();
    const request = id();
    await collection('users').insertOne({ _id: student, role: ROLES.ADVISING_STUDENT, fullName: studentId });
    await collection('studentprofiles').insertOne({
      _id: profile, user: student, studentId, advisor: advisor.id, pendingRequestTypes: ['Slot Change'],
    });
    await collection('schedules').insertOne({
      _id: schedule, student: profile, term, status: 'ready_for_student_review', slotChangeRequestsOpen: true,
      entries: [
        { _id: id(), courseOffering: offering, assignedSlots: [original._id] },
        { _id: id(), courseOffering: otherOffering, assignedSlots: [otherSlot._id] },
      ],
    });
    await collection('studentschedules').insertOne({
      student, studentProfile: profile, termId: term, term: { academicYear: '2026/2027', season: 'Spring' },
      groupNumber: 'Advising', status: 'Ready for Student Review',
      courses: [{ courseCode: 'CSEN 101', courseName: 'Computing', creditHours: 6, slots: [copySlot(original)] }],
    });
    await collection('slotchangerequests').insertOne({
      _id: request, student, studentProfile: profile, schedule, term, courseCode: 'CSEN 101',
      componentType: 'lecture', currentSlot: copySlot(original), status: 'Pending',
    });
    learners.push({ student, profile, schedule, request });
  }
});

after(async () => {
  if (mongoose.connection.readyState !== 1) return;
  assert.equal(mongoose.connection.name, dbName);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('compares authorized requests, rejects full or clashing slots, and commits only one claim on the last seat', async () => {
  const [first, second] = learners;
  const detail = await reviewSlotChange(advisor, first.request);
  assert.equal(detail.currentSlot.groupNumber, '1');
  assert.equal(detail.alternatives.find((slot) => slot.id === String(lastSeat._id)).remaining, 1);
  assert.equal(detail.alternatives.find((slot) => slot.id === String(full._id)).remaining, 0);
  assert.equal(detail.alternatives.find((slot) => slot.id === String(clash._id)).clashes[0].code, 'MATH 101');
  await assert.rejects(reviewSlotChange(otherAdvisor, first.request), { statusCode: 404 });
  await assert.rejects(decideSlotChange(coordinator, first.request, {
    decision: 'Approved', replacementId: String(clash._id),
  }), { statusCode: 409, message: /overlaps/ });
  await assert.rejects(decideSlotChange(coordinator, first.request, {
    decision: 'Approved', replacementId: String(full._id),
  }), { statusCode: 409, message: /full/ });

  const decisions = await Promise.allSettled(learners.map((learner, index) =>
    decideSlotChange(index === 0 ? advisor : coordinator, learner.request, {
      decision: 'Approved', replacementId: String(lastSeat._id), note: 'Group 2 confirmed',
    })));
  assert.equal(decisions.filter((decision) => decision.status === 'fulfilled').length, 1);
  const winnerIndex = decisions.findIndex((decision) => decision.status === 'fulfilled');
  const loserIndex = 1 - winnerIndex;
  assert.match(decisions[loserIndex].reason.message, /full/);
  assert.equal(decisions[winnerIndex].value.response.approvedSlot.groupNumber, '2');
  assert.equal(decisions[winnerIndex].value.response.note, 'Group 2 confirmed');

  const counts = (await readOffering()).slots.map((slot) => slot.assignedStudentsCount);
  assert.deepEqual(counts, [1, 1, 0, 4]);
  for (const [index, learner] of learners.entries()) {
    const draft = await collection('schedules').findOne({ _id: learner.schedule });
    const copy = await collection('studentschedules').findOne({ student: learner.student });
    assert.equal(draft.status, 'ready_for_student_review');
    assert.equal(copy.status, 'Ready for Student Review');
    assert.equal(String(draft.entries[0].assignedSlots[0]), String(index === winnerIndex ? lastSeat._id : original._id));
    assert.equal(copy.courses[0].slots[0].groupNumber, index === winnerIndex ? '2' : '1');
  }

  const loser = learners[loserIndex];
  const rejected = await decideSlotChange(coordinator, loser.request, { decision: 'Rejected' });
  assert.equal(rejected.status, 'Rejected');
  assert.deepEqual((await readOffering()).slots.map((slot) => slot.assignedStudentsCount), counts);
  for (const learner of learners) {
    const profile = await collection('studentprofiles').findOne({ _id: learner.profile });
    assert.deepEqual(profile.pendingRequestTypes, []);
    const notification = await collection('notifications').findOne({ recipient: learner.student });
    assert.equal(notification.link, `/slot-changes?requestId=${learner.request}`);
  }
  await assert.rejects(decideSlotChange(coordinator, loser.request, { decision: 'Rejected' }), { statusCode: 409 });
  assert.notEqual(String(first.request), String(second.request));
});
