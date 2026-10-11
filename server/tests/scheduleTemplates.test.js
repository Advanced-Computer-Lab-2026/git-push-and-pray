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
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import ScheduleTemplate from '../src/models/ScheduleTemplate.js';
import StandardScheduleGroup from '../src/models/StandardScheduleGroup.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';

const TEST_YEAR = '2098/2099';
const COURSE_CODES = ['TPLT 101', 'TPLT 102', 'TPLT 103', 'TPLT 104', 'TPLT 105', 'TPLT 106'];
const EMAIL_SUFFIX = '@student.tplt.test';

const asCoordinator = (method, url) => request(app)[method](url).set('x-role', ROLES.COORDINATOR);
const idsOf = (offering, type, group) =>
  offering.slots.filter((slot) => slot.componentType === type && slot.groupNumber === group).map((slot) => String(slot._id));
const entry = (offering, ...parts) => ({
  offering: String(offering._id),
  slots: parts.flatMap(([type, group]) => idsOf(offering, type, group)),
});
const slot = (componentType, groupNumber, day, startTime, endTime, capacity = 100) => ({
  componentType,
  groupNumber,
  day,
  startTime,
  endTime,
  location: `R-${groupNumber}-${day}-${startTime}`,
  capacity,
});

async function cleanUp() {
  const terms = await AcademicTerm.find({ academicYear: TEST_YEAR }).select('_id');
  const termIds = terms.map((term) => term._id);
  const courses = await Course.find({ code: { $in: COURSE_CODES } }).select('_id');
  const users = await User.find({ email: { $regex: `${EMAIL_SUFFIX.replace(/\./g, '\\.')}$` } }).select('_id');
  const profiles = await StudentProfile.find({ user: { $in: users.map((user) => user._id) } }).select('_id');
  const profileIds = profiles.map((profile) => profile._id);
  await StudentSchedule.deleteMany({ $or: [{ termId: { $in: termIds } }, { studentProfile: { $in: profileIds } }] });
  await StandardScheduleGroup.deleteMany({ 'term.academicYear': TEST_YEAR });
  await Schedule.deleteMany({ $or: [{ term: { $in: termIds } }, { student: { $in: profileIds } }] });
  await ScheduleTemplate.deleteMany({ term: { $in: termIds } });
  await CourseOffering.deleteMany({ $or: [{ term: { $in: termIds } }, { course: { $in: courses.map((course) => course._id) } }] });
  await StudentProfile.deleteMany({ _id: { $in: profileIds } });
  await User.deleteMany({ _id: { $in: users.map((user) => user._id) } });
  await Course.deleteMany({ code: { $in: COURSE_CODES } });
  await AcademicTerm.deleteMany({ academicYear: TEST_YEAR });
}

describe('Req 28-30: standard schedule templates', () => {
  const data = {};

  async function makeStudent(key, { role = ROLES.NORMAL_STUDENT, major = 'CS', semester = 5, inactive = false } = {}) {
    const user = await User.create({
      fullName: `Student ${key}`,
      email: `${key}${EMAIL_SUFFIX}`,
      role,
      passwordHash: 'unused-test-hash',
      accountStatus: inactive ? 'inactive' : 'active',
    });
    data[`${key}User`] = user;
    data[key] = await StudentProfile.create({
      user: user._id,
      studentId: `TT-${String(Object.keys(data).length).padStart(5, '0')}`,
      major,
      currentSemester: semester,
      studentType: role === ROLES.NORMAL_STUDENT ? 'Normal Student' : 'Advising Student',
    });
  }

  const createTemplate = (groupNumber, courses, extra = {}) =>
    asCoordinator('post', '/api/schedule-templates').send({
      term: String(data.termA._id),
      major: 'CS',
      semester: 5,
      groupNumber,
      courses,
      ...extra,
    });

  async function publish(templateId) {
    const response = await asCoordinator('put', `/api/schedule-templates/${templateId}`).send({ published: true });
    assert.equal(response.status, 200, response.body.message);
  }

  const assign = (templateId, profile) =>
    asCoordinator('post', `/api/schedule-templates/${templateId}/assign`).send({ studentProfileId: String(profile._id) });

  const seatCount = async (offering, type, group) => {
    const fresh = await CourseOffering.findById(offering._id);
    return fresh.slots.find((item) => item.componentType === type && item.groupNumber === group).assignedStudentsCount;
  };

  before(async () => {
    if (mongoose.connection.readyState === 0) await connectDatabase();
    assert.ok(env.mongoDbName.startsWith('guc_test_'), `refusing to run against database "${env.mongoDbName}"`);
    await cleanUp();

    const termDates = {
      termStart: new Date('2098-09-01'),
      teachingStart: new Date('2098-09-10'),
      teachingEnd: new Date('2098-12-20'),
      advisingDeadline: new Date('2098-09-20'),
      normalSwapDeadline: new Date('2098-09-15'),
      termEnd: new Date('2099-01-10'),
    };
    data.termA = await AcademicTerm.create({ academicYear: TEST_YEAR, season: 'Winter', dates: termDates });
    data.termB = await AcademicTerm.create({ academicYear: TEST_YEAR, season: 'Spring', dates: termDates });

    const courses = {};
    for (const code of COURSE_CODES) {
      const cohort = code === 'TPLT 106' ? { major: 'CS', recommendedSemester: 3 } : { major: 'All', recommendedSemester: 5 };
      courses[code] = await Course.create({ code, name: `Course ${code}`, creditHours: 4, courseType: 'core', faculty: 'MET', ...cohort });
    }

    data.math = await CourseOffering.create({
      course: courses['TPLT 101']._id,
      term: data.termA._id,
      published: true,
      slots: [
        slot('lecture', 'L1', 'Saturday', '08:30', '10:00'),
        slot('lecture', 'L2', 'Saturday', '10:15', '11:45'),
        slot('lecture', 'L3', 'Saturday', '15:45', '17:15'),
        slot('tutorial', 'T1', 'Saturday', '12:00', '13:30', 2),
        slot('tutorial', 'T2', 'Saturday', '13:45', '15:15', 30),
      ],
    });
    data.cs = await CourseOffering.create({
      course: courses['TPLT 102']._id,
      term: data.termA._id,
      published: true,
      slots: [
        slot('lecture', 'L1', 'Sunday', '08:30', '10:00'),
        slot('lecture', 'L1', 'Thursday', '08:30', '10:00'),
        slot('lecture', 'L2', 'Sunday', '10:15', '11:45'),
        slot('lecture', 'L2', 'Thursday', '10:15', '11:45'),
        slot('lecture', 'L3', 'Sunday', '15:45', '17:15'),
        slot('lecture', 'L3', 'Thursday', '15:45', '17:15'),
        slot('tutorial', 'T1', 'Sunday', '12:00', '13:30', 30),
        slot('tutorial', 'T2', 'Sunday', '13:45', '15:15', 30),
        slot('lab', 'Lab1', 'Monday', '12:00', '13:30', 25),
        slot('lab', 'Lab2', 'Monday', '13:45', '15:15', 25),
      ],
    });
    data.clashing = await CourseOffering.create({
      course: courses['TPLT 103']._id,
      term: data.termA._id,
      published: true,
      slots: [
        slot('lecture', 'L1', 'Saturday', '09:00', '10:30'),
        slot('lecture', 'L3', 'Saturday', '16:00', '17:00'),
        slot('tutorial', 'T1', 'Tuesday', '12:00', '13:30'),
      ],
    });
    data.unpublished = await CourseOffering.create({
      course: courses['TPLT 104']._id,
      term: data.termA._id,
      published: false,
      slots: [slot('lecture', 'L1', 'Wednesday', '08:30', '10:00')],
    });
    data.small = await CourseOffering.create({
      course: courses['TPLT 105']._id,
      term: data.termA._id,
      published: true,
      slots: [
        slot('lecture', 'L1', 'Wednesday', '08:30', '10:00', 5),
        slot('lecture', 'L2', 'Wednesday', '10:15', '11:45', 5),
        slot('tutorial', 'T1', 'Wednesday', '12:00', '13:30', 1),
        slot('tutorial', 'T2', 'Wednesday', '13:45', '15:15', 5),
        slot('lab', 'Lab1', 'Tuesday', '08:30', '10:00', 1),
      ],
    });
    data.semesterThree = await CourseOffering.create({
      course: courses['TPLT 106']._id,
      term: data.termA._id,
      published: true,
      slots: [slot('lecture', 'L1', 'Tuesday', '15:45', '17:15'), slot('tutorial', 'T1', 'Tuesday', '13:45', '15:15')],
    });
    data.otherTerm = await CourseOffering.create({
      course: courses['TPLT 101']._id,
      term: data.termB._id,
      published: true,
      slots: [slot('lecture', 'L1', 'Saturday', '08:30', '10:00'), slot('tutorial', 'T1', 'Saturday', '12:00', '13:30')],
    });

    await makeStudent('n1');
    await makeStudent('n2');
    await makeStudent('n3');
    await makeStudent('inactive', { inactive: true });
    await makeStudent('dmet', { major: 'DMET' });
    await makeStudent('sem3', { semester: 3 });
    await makeStudent('advising', { role: ROLES.ADVISING_STUDENT });
  });

  after(async () => {
    await cleanUp();
    await mongoose.disconnect();
  });

  describe('Req 28: create a template', () => {
    it('rejects users who are not coordinators', async () => {
      const response = await request(app).get('/api/schedule-templates').set('x-role', ROLES.ADVISOR);
      assert.equal(response.status, 403);
    });

    it('lists terms and only the published offerings of the chosen term, major and semester', async () => {
      const response = await asCoordinator('get', `/api/schedule-templates/options?term=${data.termA._id}&major=CS&semester=5`);
      assert.equal(response.status, 200);
      assert.ok(response.body.data.terms.some((term) => term._id === String(data.termA._id)));
      const codes = response.body.data.offerings.map((offering) => offering.course.code).sort();
      assert.deepEqual(codes, ['TPLT 101', 'TPLT 102', 'TPLT 103', 'TPLT 105']);

      const semesterThree = await asCoordinator('get', `/api/schedule-templates/options?term=${data.termA._id}&major=CS&semester=3`);
      assert.ok(semesterThree.body.data.offerings.some((offering) => offering.course.code === 'TPLT 106'));
      const dmetThree = await asCoordinator('get', `/api/schedule-templates/options?term=${data.termA._id}&major=DMET&semester=3`);
      assert.ok(!dmetThree.body.data.offerings.some((offering) => offering.course.code === 'TPLT 106'));
    });

    it('rejects a course that belongs to another semester', async () => {
      const response = await createTemplate(1, [entry(data.semesterThree, ['lecture', 'L1'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /not a CS semester 5 course/);
    });

    it('requires the tutorial group to belong to the chosen lecture group', async () => {
      const response = await createTemplate(1, [entry(data.small, ['lecture', 'L1'], ['tutorial', 'T2'], ['lab', 'Lab1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /belongs to lecture group 2/);
    });

    it('creates a valid template as an unpublished draft and copies it for the swap feature', async () => {
      const response = await createTemplate(1, [
        entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1']),
        entry(data.cs, ['lecture', 'L1'], ['tutorial', 'T1'], ['lab', 'Lab1']),
      ]);
      assert.equal(response.status, 201, response.body.message);
      assert.equal(response.body.data.published, false);
      assert.equal(response.body.data.courses[1].slots.length, 4);
      data.group1 = response.body.data;

      const copy = await StandardScheduleGroup.findOne({ 'term.academicYear': TEST_YEAR, major: 'CS', semester: 5, groupNumber: '1' });
      assert.ok(copy);
      assert.equal(copy.published, false);
      assert.deepEqual(copy.courses.map((course) => course.courseCode), ['TPLT 101', 'TPLT 102']);
    });

    it('ignores a "published" flag sent on create', async () => {
      const response = await createTemplate(2, [entry(data.math, ['lecture', 'L2'], ['tutorial', 'T2'])], { published: true });
      assert.equal(response.status, 201, response.body.message);
      assert.equal(response.body.data.published, false);
      data.groupB = response.body.data;
    });

    it('requires group N to use lecture group N', async () => {
      const response = await createTemplate(3, [entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /must use lecture group 3/);
    });

    it('requires the same tutorial group in every course', async () => {
      const response = await createTemplate(3, [
        entry(data.math, ['lecture', 'L3'], ['tutorial', 'T1']),
        entry(data.cs, ['lecture', 'L3'], ['tutorial', 'T2'], ['lab', 'Lab1']),
      ]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /same tutorial group/);
    });

    it('rejects a group number that is not a positive whole number', async () => {
      const response = await createTemplate(0, [entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /positive whole number/);
    });

    it('rejects a duplicate term + major + semester + group', async () => {
      const response = await createTemplate(1, [entry(data.math, ['lecture', 'L1'], ['tutorial', 'T2'])]);
      assert.equal(response.status, 409);
      assert.match(response.body.message, /already exists/);
    });

    it('rejects a timetable clash between courses', async () => {
      const response = await createTemplate(1, [
        entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1']),
        entry(data.clashing, ['lecture', 'L1'], ['tutorial', 'T1']),
      ]);
      assert.equal(response.status, 409);
      assert.match(response.body.message, /clashes/);
    });

    it('rejects an unpublished offering', async () => {
      const response = await createTemplate(1, [entry(data.unpublished, ['lecture', 'L1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /not published/);
    });

    it('rejects an offering from another term', async () => {
      const response = await createTemplate(1, [entry(data.otherTerm, ['lecture', 'L1'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /not offered in the selected term/);
    });

    it('rejects a course with a missing component', async () => {
      const response = await createTemplate(1, [entry(data.cs, ['lecture', 'L1'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /missing a lab slot/);
    });

    it('rejects a slot that belongs to another course', async () => {
      const response = await createTemplate(1, [
        { offering: String(data.math._id), slots: [...idsOf(data.math, 'lecture', 'L1'), ...idsOf(data.cs, 'tutorial', 'T1')] },
      ]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /Select valid slots/);
    });

    it('rejects half of a lecture group that meets twice a week', async () => {
      const [firstLecture] = idsOf(data.cs, 'lecture', 'L1');
      const response = await createTemplate(1, [
        { offering: String(data.cs._id), slots: [firstLecture, ...idsOf(data.cs, 'tutorial', 'T1'), ...idsOf(data.cs, 'lab', 'Lab1')] },
      ]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /meets 2 times a week/);
    });

    it('rejects two groups of the same type for one course', async () => {
      const response = await createTemplate(1, [entry(data.math, ['lecture', 'L1'], ['lecture', 'L2'], ['tutorial', 'T1'])]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /only one lecture group/);
    });

    it('rejects the same course twice', async () => {
      const course = entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1']);
      const response = await createTemplate(1, [course, course]);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /added twice/);
    });

    it('rejects an empty template, a bad term, a bad offering ID and an invalid major', async () => {
      assert.equal((await createTemplate(3, [])).status, 400);
      assert.equal((await createTemplate(3, [entry(data.math, ['lecture', 'L3'], ['tutorial', 'T1'])], { term: 'abc' })).status, 404);
      assert.equal((await createTemplate(3, [{ offering: 'abc', slots: [] }])).status, 400);
      const badMajor = await createTemplate(3, [entry(data.math, ['lecture', 'L3'], ['tutorial', 'T1'])], { major: 'cs' });
      assert.equal(badMajor.status, 400);
      assert.equal(await ScheduleTemplate.countDocuments({ term: data.termA._id, groupNumber: 3 }), 0);
    });
  });

  describe('Req 29: list, view and update templates', () => {
    it('lists templates with their term and filters by semester', async () => {
      const all = await asCoordinator('get', `/api/schedule-templates?term=${data.termA._id}`);
      assert.equal(all.status, 200);
      assert.equal(all.body.data.length, 2);
      assert.equal(all.body.data[0].term.season, 'Winter');
      const none = await asCoordinator('get', `/api/schedule-templates?term=${data.termA._id}&semester=6`);
      assert.equal(none.body.data.length, 0);
    });

    it('returns one template with offerings, course names and slots filled in', async () => {
      const response = await asCoordinator('get', `/api/schedule-templates/${data.group1._id}`);
      assert.equal(response.status, 200);
      assert.equal(response.body.data.term.season, 'Winter');
      assert.equal(response.body.data.courses[0].offering.course.code, 'TPLT 101');
      assert.ok(response.body.data.courses[0].offering.slots.length > 0);
    });

    it('returns 404 for a missing or malformed template ID', async () => {
      assert.equal((await asCoordinator('get', '/api/schedule-templates/abc')).status, 404);
      assert.equal((await asCoordinator('get', `/api/schedule-templates/${new mongoose.Types.ObjectId()}`)).status, 404);
    });

    it('updates courses and group number, never changes the term, and moves the swap copy', async () => {
      const response = await asCoordinator('put', `/api/schedule-templates/${data.groupB._id}`).send({
        groupNumber: 3,
        term: String(data.termB._id),
        courses: [
          entry(data.math, ['lecture', 'L3'], ['tutorial', 'T2']),
          entry(data.cs, ['lecture', 'L3'], ['tutorial', 'T2'], ['lab', 'Lab2']),
        ],
      });
      assert.equal(response.status, 200, response.body.message);
      assert.equal(response.body.data.groupNumber, 3);
      assert.equal(String(response.body.data.term), String(data.termA._id));
      data.groupB = response.body.data;
      assert.ok(await StandardScheduleGroup.exists({ 'term.academicYear': TEST_YEAR, semester: 5, groupNumber: '3' }));
      assert.equal(await StandardScheduleGroup.exists({ 'term.academicYear': TEST_YEAR, semester: 5, groupNumber: '2' }), null);
    });

    it('rejects a new group number that does not match the chosen lectures', async () => {
      const response = await asCoordinator('put', `/api/schedule-templates/${data.groupB._id}`).send({ groupNumber: 2 });
      assert.equal(response.status, 400);
      assert.match(response.body.message, /must use lecture group 2/);
    });

    it('applies the same rules as create on update', async () => {
      const clash = await asCoordinator('put', `/api/schedule-templates/${data.groupB._id}`).send({
        courses: [entry(data.math, ['lecture', 'L3'], ['tutorial', 'T1']), entry(data.clashing, ['lecture', 'L3'], ['tutorial', 'T1'])],
      });
      assert.equal(clash.status, 409);
      const duplicate = await asCoordinator('put', `/api/schedule-templates/${data.groupB._id}`).send({
        groupNumber: 1,
        courses: [entry(data.math, ['lecture', 'L1'], ['tutorial', 'T2'])],
      });
      assert.equal(duplicate.status, 409);
    });

    it('publishes a template and re-checks its offerings when publishing', async () => {
      await publish(data.group1._id);
      await publish(data.groupB._id);
      const copy = await StandardScheduleGroup.findOne({ 'term.academicYear': TEST_YEAR, semester: 5, groupNumber: '1' });
      assert.equal(copy.published, true);

      const draft = await createTemplate(2, [entry(data.math, ['lecture', 'L2'], ['tutorial', 'T1'])]);
      assert.equal(draft.status, 201, draft.body.message);
      data.draft = draft.body.data;
      await CourseOffering.updateOne({ _id: data.math._id }, { published: false });
      const blocked = await asCoordinator('put', `/api/schedule-templates/${data.draft._id}`).send({ published: true });
      await CourseOffering.updateOne({ _id: data.math._id }, { published: true });
      assert.equal(blocked.status, 400);
      assert.match(blocked.body.message, /not published/);
    });
  });

  describe('Req 30: assign and reassign normal students', () => {
    it('lists only the normal students of the same major and semester', async () => {
      const response = await asCoordinator('get', `/api/schedule-templates/${data.group1._id}/students`);
      assert.equal(response.status, 200);
      const ids = response.body.data.map((student) => student.studentId).sort();
      const expected = ['n1', 'n2', 'n3', 'inactive'].map((key) => data[key].studentId).sort();
      assert.deepEqual(ids, expected);
      assert.ok(response.body.data.every((student) => student.currentGroup === null));
    });

    it('rejects assigning to an unpublished template', async () => {
      const response = await assign(data.draft._id, data.n1);
      assert.equal(response.status, 400);
      assert.match(response.body.message, /Only published templates/);
    });

    it('rejects advising, inactive, mismatched and unknown students', async () => {
      assert.match((await assign(data.group1._id, data.advising)).body.message, /Only normal students/);
      assert.match((await assign(data.group1._id, data.inactive)).body.message, /inactive/);
      assert.match((await assign(data.group1._id, data.dmet)).body.message, /CS semester 5 students only/);
      assert.match((await assign(data.group1._id, data.sem3)).body.message, /CS semester 5 students only/);
      const unknown = await asCoordinator('post', `/api/schedule-templates/${data.group1._id}/assign`).send({ studentProfileId: 'abc' });
      assert.equal(unknown.status, 404);
    });

    it('assigning creates the processed schedule, updates seat counts and the student status', async () => {
      const response = await assign(data.group1._id, data.n1);
      assert.equal(response.status, 200, response.body.message);

      const schedule = await Schedule.findOne({ student: data.n1._id });
      assert.equal(schedule.status, 'processed');
      assert.equal(String(schedule.template), String(data.group1._id));
      assert.equal(await seatCount(data.math, 'tutorial', 'T1'), 1);

      const studentSchedule = await StudentSchedule.findOne({ studentProfile: data.n1._id });
      assert.equal(studentSchedule.status, 'Processed');
      assert.equal(String(studentSchedule.student), String(data.n1User._id));
      assert.equal(studentSchedule.groupNumber, '1');
      assert.deepEqual(studentSchedule.courses.map((course) => course.courseCode), ['TPLT 101', 'TPLT 102']);
      const csCourse = studentSchedule.courses.find((course) => course.courseCode === 'TPLT 102');
      assert.deepEqual(csCourse.slots.map((item) => `${item.type} ${item.groupNumber} ${item.day}`).sort(), [
        'lab Lab1 Monday',
        'lecture L1 Sunday',
        'lecture L1 Thursday',
        'tutorial T1 Sunday',
      ]);

      const profile = await StudentProfile.findById(data.n1._id);
      assert.equal(profile.workflowStatus, 'Schedule Assigned');
    });

    it('the assigned student sees the schedule in the Schedules tab (My Schedule API)', async () => {
      const token = jwt.sign({ id: data.n1User._id, role: ROLES.NORMAL_STUDENT }, env.jwtSecret, { expiresIn: '1h' });
      const response = await request(app).get('/api/schedules/me/processed').set('Authorization', `Bearer ${token}`);
      assert.equal(response.status, 200, response.body.message);
      assert.equal(response.body.data.groupNumber, '1');
      const saturday = response.body.data.week.find((day) => day.day === 'Saturday');
      assert.deepEqual(saturday.sessions.map((session) => `${session.courseCode} ${session.type} ${session.startTime}`), [
        'TPLT 101 lecture 08:30',
        'TPLT 101 tutorial 12:00',
      ]);
      assert.equal(response.body.data.totalCreditHours, 8);
    });

    it('rejects assigning a student who is already in the group', async () => {
      const response = await assign(data.group1._id, data.n1);
      assert.equal(response.status, 409);
      assert.match(response.body.message, /already in this group/);
    });

    it('blocks assignment when a slot is full', async () => {
      assert.equal((await assign(data.group1._id, data.n2)).status, 200);
      const full = await assign(data.group1._id, data.n3);
      assert.equal(full.status, 409);
      assert.match(full.body.message, /is full/);
      assert.equal(await Schedule.countDocuments({ student: data.n3._id }), 0);
      assert.equal(await StudentSchedule.countDocuments({ studentProfile: data.n3._id }), 0);
    });

    it('moves a student to another group: one schedule, new slots, seats updated', async () => {
      const response = await assign(data.groupB._id, data.n1);
      assert.equal(response.status, 200, response.body.message);
      assert.equal(await Schedule.countDocuments({ student: data.n1._id }), 1);
      assert.equal(await StudentSchedule.countDocuments({ studentProfile: data.n1._id }), 1);
      const studentSchedule = await StudentSchedule.findOne({ studentProfile: data.n1._id });
      assert.equal(studentSchedule.groupNumber, '3');
      assert.equal(await seatCount(data.math, 'tutorial', 'T1'), 1);
      assert.equal(await seatCount(data.math, 'tutorial', 'T2'), 1);
    });

    it('does not count a moving student twice in a lab both groups share', async () => {
      const groupA = await createTemplate(1, [entry(data.small, ['lecture', 'L1'], ['tutorial', 'T1'], ['lab', 'Lab1'])], { major: 'DMET' });
      const groupB = await createTemplate(2, [entry(data.small, ['lecture', 'L2'], ['tutorial', 'T2'], ['lab', 'Lab1'])], { major: 'DMET' });
      assert.equal(groupA.status, 201, groupA.body.message);
      assert.equal(groupB.status, 201, groupB.body.message);
      await publish(groupA.body.data._id);
      await publish(groupB.body.data._id);
      assert.equal((await assign(groupA.body.data._id, data.dmet)).status, 200);
      const moved = await assign(groupB.body.data._id, data.dmet);
      assert.equal(moved.status, 200, moved.body.message);
      assert.equal(await seatCount(data.small, 'lab', 'Lab1'), 1);
      assert.equal(await seatCount(data.small, 'tutorial', 'T1'), 0);
      assert.equal(await seatCount(data.small, 'tutorial', 'T2'), 1);
    });

    it('editing a template with students updates their schedules and seat counts', async () => {
      const response = await asCoordinator('put', `/api/schedule-templates/${data.group1._id}`).send({
        courses: [
          entry(data.math, ['lecture', 'L1'], ['tutorial', 'T2']),
          entry(data.cs, ['lecture', 'L1'], ['tutorial', 'T2'], ['lab', 'Lab1']),
        ],
      });
      assert.equal(response.status, 200, response.body.message);
      const schedule = await Schedule.findOne({ student: data.n2._id });
      const slots = schedule.entries.flatMap((item) => item.assignedSlots.map(String));
      assert.ok(slots.includes(idsOf(data.math, 'tutorial', 'T2')[0]));
      assert.ok(!slots.includes(idsOf(data.math, 'tutorial', 'T1')[0]));
      assert.equal(await seatCount(data.math, 'tutorial', 'T1'), 0);
      assert.equal(await seatCount(data.math, 'tutorial', 'T2'), 2);

      const studentSchedule = await StudentSchedule.findOne({ studentProfile: data.n2._id });
      const mathTutorial = studentSchedule.courses.find((course) => course.courseCode === 'TPLT 101').slots.find((item) => item.type === 'tutorial');
      assert.equal(mathTutorial.groupNumber, 'T2');
      assert.equal(mathTutorial.startTime, '13:45');
    });

    it('blocks edits that would break the assigned students', async () => {
      const semester = await asCoordinator('put', `/api/schedule-templates/${data.group1._id}`).send({ semester: 6 });
      assert.equal(semester.status, 409);
      const unpublish = await asCoordinator('put', `/api/schedule-templates/${data.group1._id}`).send({ published: false });
      assert.equal(unpublish.status, 409);
      assert.equal((await assign(data.group1._id, data.n3)).status, 200);
      const tooSmall = await asCoordinator('put', `/api/schedule-templates/${data.group1._id}`).send({
        courses: [
          entry(data.math, ['lecture', 'L1'], ['tutorial', 'T1']),
          entry(data.cs, ['lecture', 'L1'], ['tutorial', 'T1'], ['lab', 'Lab1']),
          entry(data.small, ['lecture', 'L1'], ['tutorial', 'T1'], ['lab', 'Lab1']),
        ],
      });
      assert.equal(tooSmall.status, 409);
      assert.match(tooSmall.body.message, /is full/);
      const unchanged = await Schedule.findOne({ student: data.n3._id });
      assert.equal(unchanged.entries.length, 2);
    });
  });
});
