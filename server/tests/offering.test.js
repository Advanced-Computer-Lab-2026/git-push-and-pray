import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';

let testCourse;
let testTerm;

const validSlot = () => ({
  componentType: 'lecture',
  groupNumber: 'G1',
  day: 'Sunday',
  startTime: '08:30',
  endTime: '10:00',
  location: 'Hall C1',
  capacity: 100,
});

before(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName });
  }
});

after(async () => {
  await CourseOffering.deleteMany({ _id: { $in: [testCourse?._id, testTerm?._id] } });
  if (testCourse) await Course.deleteOne({ _id: testCourse._id });
  if (testTerm) await AcademicTerm.deleteOne({ _id: testTerm._id });
  await CourseOffering.deleteMany({ course: testCourse?._id });
  await mongoose.disconnect();
});

beforeEach(async () => {
  const oldTestCourses = await Course.find({ code: 'CSEN 102 TEST' }).select('_id');
  const oldTestTerms = await AcademicTerm.find({ academicYear: '2026/2027 TEST' }).select('_id');
  await CourseOffering.deleteMany({
    $or: [
      { course: { $in: oldTestCourses.map((course) => course._id) } },
      { term: { $in: oldTestTerms.map((term) => term._id) } },
    ],
  });
  await Course.deleteMany({ code: 'CSEN 102 TEST' });
  await AcademicTerm.deleteMany({ academicYear: '2026/2027 TEST' });

  // Req 18 fixture: Course in catalogue
  testCourse = await Course.create({
    code: 'CSEN 102 TEST',
    name: 'Introduction to Computer Science',
    creditHours: 6,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  });

  // Req 16 fixture: Academic Term
  testTerm = await AcademicTerm.create({
    academicYear: '2026/2027 TEST',
    season: 'Winter',
    dates: {
      termStart: new Date('2026-10-01'),
      termEnd: new Date('2027-02-01'),
      teachingStart: new Date('2026-10-08'),
      teachingEnd: new Date('2027-01-15'),
      advisingDeadline: new Date('2026-10-20'),
      normalSwapDeadline: new Date('2026-10-22'),
    },
  });
});

test('Req 22: Administrator successfully creates course offering with lecture, tutorial, and lab slots', async () => {
  const payload = {
    course: testCourse._id.toString(),
    term: testTerm._id.toString(),
    eligibleGroups: ['CSEN-G1', 'CSEN-G2'],
    published: false,
    slots: [
      {
        componentType: 'lecture',
        groupNumber: 'G1',
        day: 'Saturday',
        startTime: '08:30',
        endTime: '10:00',
        location: 'Hall C1',
        capacity: 120,
      },
      {
        componentType: 'tutorial',
        groupNumber: 'G1',
        day: 'Monday',
        startTime: '10:15',
        endTime: '11:45',
        location: 'B4.101',
        capacity: 30,
      },
      {
        componentType: 'lab',
        groupNumber: 'G1',
        day: 'Wednesday',
        startTime: '12:00',
        endTime: '13:30',
        location: 'Lab 3',
        capacity: 25,
      },
    ],
  };

  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send(payload);

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.slots.length, 3);
  assert.equal(response.body.data.course.code, 'CSEN 102 TEST');
  assert.equal(response.body.data.term.season, 'Winter');
  assert.equal(response.body.data.published, false);

  // Verify virtual remainingCapacity is calculated
  const lectureSlot = response.body.data.slots.find((s) => s.componentType === 'lecture');
  assert.equal(lectureSlot.capacity, 120);
  assert.equal(lectureSlot.assignedStudentsCount, 0);
  assert.equal(lectureSlot.remainingCapacity, 120);
});

test('Req 22: Remaining capacity is correctly calculated when assigned students exist', async () => {
  const payload = {
    course: testCourse._id.toString(),
    term: testTerm._id.toString(),
    slots: [
      {
        componentType: 'lecture',
        groupNumber: 'G1',
        day: 'Sunday',
        startTime: '08:30',
        endTime: '10:00',
        location: 'Hall C2',
        capacity: 100,
        assignedStudentsCount: 40,
      },
    ],
  };

  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send(payload);

  assert.equal(response.status, 201);
  const slot = response.body.data.slots[0];
  assert.equal(slot.capacity, 100);
  assert.equal(slot.assignedStudentsCount, 40);
  assert.equal(slot.remainingCapacity, 60);
});

test('Req 22 Dependency (Req 18): Rejects creation if Course does not exist in catalogue', async () => {
  const fakeCourseId = new mongoose.Types.ObjectId().toString();

  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send({
      course: fakeCourseId,
      term: testTerm._id.toString(),
      slots: [validSlot()],
    });

  assert.equal(response.status, 404);
  assert.match(response.body.message, /Referenced course does not exist/);
});

test('Req 22 Dependency (Req 16): Rejects creation if Academic Term does not exist', async () => {
  const fakeTermId = new mongoose.Types.ObjectId().toString();

  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send({
      course: testCourse._id.toString(),
      term: fakeTermId,
      slots: [validSlot()],
    });

  assert.equal(response.status, 404);
  assert.match(response.body.message, /Referenced academic term does not exist/);
});

test('Req 22: Rejects duplicate offering for same course in same academic term', async () => {
  const payload = {
    course: testCourse._id.toString(),
    term: testTerm._id.toString(),
    slots: [validSlot()],
  };

  const firstResponse = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send(payload);
  assert.equal(firstResponse.status, 201);

  const duplicateResponse = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send(payload);
  assert.equal(duplicateResponse.status, 409);
  assert.match(duplicateResponse.body.message, /already exists/);
});

test('Req 22: Rejects non-administrator role attempting to create offering', async () => {
  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'normal-student')
    .send({
      course: testCourse._id.toString(),
      term: testTerm._id.toString(),
      slots: [],
    });

  assert.equal(response.status, 403);
});

test('Req 22: Validates slot type and required fields', async () => {
  const invalidSlotPayload = {
    course: testCourse._id.toString(),
    term: testTerm._id.toString(),
    slots: [
      {
        componentType: 'invalid-type',
        groupNumber: 'G1',
        day: 'Monday',
        startTime: '08:30',
        endTime: '10:00',
        location: 'Hall C1',
        capacity: 50,
      },
    ],
  };

  const response = await request(app)
    .post('/api/offerings')
    .set('x-role', 'administrator')
    .send(invalidSlotPayload);

  assert.equal(response.status, 400);
  assert.match(response.body.message, /lecture/i);
  assert.match(response.body.message, /tutorial/i);
  assert.match(response.body.message, /lab/i);
});

test('Req 22: Retrieves course offerings list and single offering by id', async () => {
  const created = await CourseOffering.create({
    course: testCourse._id,
    term: testTerm._id,
    slots: [
      {
        componentType: 'lecture',
        groupNumber: 'G1',
        day: 'Saturday',
        startTime: '08:30',
        endTime: '10:00',
        location: 'Hall C1',
        capacity: 100,
      },
    ],
  });

  const listRes = await request(app).get('/api/offerings').set('x-role', 'administrator');
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.data));
  assert.ok(listRes.body.data.length >= 1);

  const singleRes = await request(app).get(`/api/offerings/${created._id}`).set('x-role', 'administrator');
  assert.equal(singleRes.status, 200);
  assert.equal(singleRes.body.data.course.code, 'CSEN 102 TEST');
});
