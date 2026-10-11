import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { ROLES } from '../src/constants/roles.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';

const TEST_YEAR = '2097/2098';
const EMAIL_SUFFIX = '@wsched.test';

async function cleanUp() {
  const users = await User.find({ email: { $regex: `${EMAIL_SUFFIX.replace(/\./g, '\\.')}$` } }).select('_id');
  const profiles = await StudentProfile.find({ user: { $in: users.map((user) => user._id) } }).select('_id');
  await StudentSchedule.deleteMany({ studentProfile: { $in: profiles.map((profile) => profile._id) } });
  await StudentProfile.deleteMany({ _id: { $in: profiles.map((profile) => profile._id) } });
  await User.deleteMany({ _id: { $in: users.map((user) => user._id) } });
  await AcademicTerm.deleteMany({ academicYear: TEST_YEAR });
}

const courses = [
  {
    courseCode: 'WS 101',
    courseName: 'Weekly Course A',
    creditHours: 4,
    slots: [
      { type: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '12:00', endTime: '13:30', room: 'C7.1' },
      { type: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'H1' },
    ],
  },
  {
    courseCode: 'WS 102',
    courseName: 'Weekly Course B',
    creditHours: 6,
    slots: [{ type: 'lab', groupNumber: 'Lab2', day: 'Monday', startTime: '10:15', endTime: '11:45', room: 'C6.2' }],
  },
];

describe('Req 31: weekly schedule view', () => {
  const data = {};
  const tokens = {};
  const as = (who) => (url) => request(app).get(url).set('Authorization', `Bearer ${tokens[who]}`);

  async function makeUser(key, role) {
    data[`${key}User`] = await User.create({
      fullName: `Weekly ${key}`,
      email: `${key}${EMAIL_SUFFIX}`,
      role,
      passwordHash: 'unused-test-hash',
    });
    tokens[key] = jwt.sign({ id: data[`${key}User`]._id, role }, env.jwtSecret, { expiresIn: '1h' });
  }

  async function makeStudent(key, role) {
    await makeUser(key, role);
    data[key] = await StudentProfile.create({
      user: data[`${key}User`]._id,
      studentId: `WS-${String(Object.keys(data).length).padStart(5, '0')}`,
      major: 'CS',
      currentSemester: 5,
    });
  }

  const scheduleFor = (key, term, status, extra = {}) => StudentSchedule.create({
    student: data[`${key}User`]._id,
    studentProfile: data[key]._id,
    term: { academicYear: term.academicYear, season: term.season },
    termId: term._id,
    groupNumber: '1',
    status,
    courses,
    ...extra,
  });

  before(async () => {
    if (mongoose.connection.readyState === 0) await connectDatabase();
    assert.ok(env.mongoDbName.startsWith('guc_test_'), `refusing to run against database "${env.mongoDbName}"`);
    await cleanUp();

    const day = 24 * 60 * 60 * 1000;
    const datesAround = (center) => ({
      termStart: new Date(center - 60 * day),
      teachingStart: new Date(center - 50 * day),
      teachingEnd: new Date(center + 40 * day),
      advisingDeadline: new Date(center - 30 * day),
      normalSwapDeadline: new Date(center - 40 * day),
      termEnd: new Date(center + 60 * day),
    });
    data.activeTerm = await AcademicTerm.create({ academicYear: TEST_YEAR, season: 'Winter', dates: datesAround(Date.now()) });
    data.oldTerm = await AcademicTerm.create({ academicYear: TEST_YEAR, season: 'Summer', dates: datesAround(Date.now() - 400 * day) });

    await makeStudent('normal', ROLES.NORMAL_STUDENT);
    await makeStudent('otherNormal', ROLES.NORMAL_STUDENT);
    await makeStudent('advising', ROLES.ADVISING_STUDENT);
    await makeUser('advisor', ROLES.ADVISOR);
    await makeUser('coordinator', ROLES.COORDINATOR);
    await makeUser('admin', ROLES.ADMINISTRATOR);

    await scheduleFor('normal', data.activeTerm, 'Processed');
    await scheduleFor('normal', data.oldTerm, 'Processed', { groupNumber: '9', courses: [] });
    await scheduleFor('advising', data.activeTerm, 'Draft');
  });

  after(async () => {
    await cleanUp();
    await mongoose.disconnect();
  });

  it('shows a normal student their processed schedule as a Saturday-Friday week with days off', async () => {
    const response = await as('normal')('/api/weekly-schedules/me');
    assert.equal(response.status, 200, response.body.message);
    const { schedule, student } = response.body.data;
    assert.equal(student.studentId, data.normal.studentId);
    assert.equal(schedule.term.season, 'Winter');
    assert.equal(schedule.groupNumber, '1');
    assert.equal(schedule.totalCreditHours, 10);
    assert.deepEqual(schedule.week.map((day) => day.day), ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    assert.deepEqual(schedule.daysOff, ['Sunday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    const saturday = schedule.week.find((day) => day.day === 'Saturday');
    assert.deepEqual(saturday.sessions.map((session) => `${session.courseCode} ${session.type} ${session.startTime} ${session.room}`), [
      'WS 101 lecture 08:30 H1',
      'WS 101 tutorial 12:00 C7.1',
    ]);
  });

  it('uses the schedule of the current term (dates include today) when a student has several', async () => {
    const response = await as('normal')('/api/weekly-schedules/me');
    assert.equal(response.body.data.schedule.groupNumber, '1');
  });

  it('hides an advising student\'s incomplete draft and shows it once ready for review', async () => {
    const hidden = await as('advising')('/api/weekly-schedules/me');
    assert.equal(hidden.status, 200);
    assert.equal(hidden.body.data.schedule, null);

    await StudentSchedule.updateOne({ studentProfile: data.advising._id }, { status: 'Ready for Student Review' });
    const visible = await as('advising')('/api/weekly-schedules/me');
    assert.equal(visible.body.data.schedule.status, 'Ready for Student Review');
    await StudentSchedule.updateOne({ studentProfile: data.advising._id }, { status: 'Draft' });
  });

  it('lets a student open only their own schedule', async () => {
    assert.equal((await as('normal')(`/api/weekly-schedules/students/${data.normal._id}`)).status, 200);
    assert.equal((await as('normal')(`/api/weekly-schedules/students/${data.otherNormal._id}`)).status, 403);
  });

  it('lets an advisor view an advising student\'s draft but not a normal student', async () => {
    const advising = await as('advisor')(`/api/weekly-schedules/students/${data.advising._id}`);
    assert.equal(advising.status, 200);
    assert.equal(advising.body.data.schedule.status, 'Draft');
    assert.equal((await as('advisor')(`/api/weekly-schedules/students/${data.normal._id}`)).status, 403);
  });

  it('lets the coordinator and the administrator view both normal and advising students', async () => {
    for (const viewer of ['coordinator', 'admin']) {
      assert.equal((await as(viewer)(`/api/weekly-schedules/students/${data.normal._id}`)).status, 200);
      assert.equal((await as(viewer)(`/api/weekly-schedules/students/${data.advising._id}`)).status, 200);
    }
  });

  it('reports a student without a schedule, a bad ID and a missing login', async () => {
    const empty = await as('coordinator')(`/api/weekly-schedules/students/${data.otherNormal._id}`);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.data.schedule, null);
    assert.equal((await as('coordinator')('/api/weekly-schedules/students/abc')).status, 404);
    assert.equal((await request(app).get('/api/weekly-schedules/me')).status, 401);
    assert.equal((await as('coordinator')('/api/weekly-schedules/me')).status, 403);
  });

  it('searches only the students each staff member may view', async () => {
    const advisorResults = await as('advisor')('/api/weekly-schedules/students?search=Weekly');
    assert.equal(advisorResults.status, 200);
    assert.deepEqual(advisorResults.body.data.map((student) => student.studentType), ['Advising Student']);

    const coordinatorResults = await as('coordinator')('/api/weekly-schedules/students?search=Weekly');
    assert.equal(coordinatorResults.body.data.length, 3);

    const byId = await as('coordinator')(`/api/weekly-schedules/students?search=${data.normal.studentId}`);
    assert.deepEqual(byId.body.data.map((student) => student.studentId), [data.normal.studentId]);

    assert.deepEqual((await as('coordinator')('/api/weekly-schedules/students?search=W')).body.data, []);
    assert.equal((await as('normal')('/api/weekly-schedules/students?search=Weekly')).status, 403);
  });

  describe('Req 32: registered courses and credit hours', () => {
    it('lists each registered course with its credit hours and the total', async () => {
      const response = await as('normal')('/api/weekly-schedules/me/courses');
      assert.equal(response.status, 200, response.body.message);
      const { registration } = response.body.data;
      assert.equal(registration.term.season, 'Winter');
      assert.equal(registration.groupNumber, '1');
      assert.deepEqual(registration.courses, [
        { courseCode: 'WS 101', courseName: 'Weekly Course A', creditHours: 4 },
        { courseCode: 'WS 102', courseName: 'Weekly Course B', creditHours: 6 },
      ]);
      assert.equal(registration.courseCount, 2);
      assert.equal(registration.totalCreditHours, 10);
    });

    it('counts an advising student\'s courses as registered only once the schedule is processed', async () => {
      for (const status of ['Draft', 'Ready for Student Review']) {
        await StudentSchedule.updateOne({ studentProfile: data.advising._id }, { status });
        const response = await as('advising')('/api/weekly-schedules/me/courses');
        assert.equal(response.status, 200);
        assert.equal(response.body.data.registration, null, `${status} must not count as registered`);
      }
      await StudentSchedule.updateOne({ studentProfile: data.advising._id }, { status: 'Processed' });
      const processed = await as('advising')('/api/weekly-schedules/me/courses');
      assert.equal(processed.body.data.registration.totalCreditHours, 10);
      await StudentSchedule.updateOne({ studentProfile: data.advising._id }, { status: 'Draft' });
    });

    it('returns no registration for a student without a schedule, and is for students only', async () => {
      const empty = await as('otherNormal')('/api/weekly-schedules/me/courses');
      assert.equal(empty.status, 200);
      assert.equal(empty.body.data.registration, null);
      assert.equal((await as('coordinator')('/api/weekly-schedules/me/courses')).status, 403);
      assert.equal((await request(app).get('/api/weekly-schedules/me/courses')).status, 401);
    });
  });
});
