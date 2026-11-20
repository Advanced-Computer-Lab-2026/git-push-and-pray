import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import Schedule from '../src/models/Schedule.js';
import { applyApprovedHoursAndCourses } from '../src/services/extraHoursPaymentNowService.js';

const oid = () => new mongoose.Types.ObjectId();

test('advising overview, term-specific draft, course eligibility and bachelor companion settlement', async () => {
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 4000 });
  try {
    await Schedule.init();
    const db = mongoose.connection.db;
    const user = oid();
    const student = oid();
    const winter = oid();
    const spring = oid();
    const term = (id, season) => ({ _id: id, season, academicYear: '2026/2027', status: 'Active' });
    await db.collection('academicterms').insertMany([term(winter, 'Winter'), term(spring, 'Spring')]);
    await db.collection('users').insertOne({ _id: user, fullName: 'Advising Test Student', role: 'advising-student' });
    await db.collection('studentprofiles').insertOne({ _id: student, user, studentId: '64-45678',
      major: 'CS', currentSemester: 8, gpa: 2.1, advisingReason: 'transfer from another major/university' });

    const addCourse = (code, name, fields = {}) => ({ _id: oid(), code, codeKey: code.toLowerCase(), name,
      creditHours: 2, courseType: 'core', major: 'All', ...fields });
    const english = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'].map((code) =>
      addCourse(code, code, { recommendedSemester: 4 }));
    const early = addCourse('CSEN 601', 'Early required course', { recommendedSemester: 6 });
    const project = addCourse('BACH 800', 'Bachelor Project', { creditHours: 12 });
    const companion = addCourse('CSEN 701', 'Core companion', { prerequisites: [early.code], recommendedSemester: 7 });
    const wrongSeason = addCourse('CSEN 702', 'Spring only', { offeringSeasons: ['Spring'] });
    const unmet = addCourse('CSEN 703', 'Unmet prerequisite', { prerequisites: ['MATH 801'] });
    const future = addCourse('CSEN 901', 'Future course', { recommendedSemester: 9 });
    const hidden = addCourse('CSEN 705', 'Unpublished');
    await db.collection('courses').insertMany([...english, early, project, companion, wrongSeason, unmet, future, hidden]);
    await db.collection('enrollments').insertMany([...english, early].map((course) =>
      ({ student: user, term: spring, course: course._id, status: 'completed', grade: 'A' })));
    await db.collection('courseofferings').insertMany([early, project, companion, wrongSeason, unmet, future, hidden].map((course) =>
      ({ _id: oid(), term: winter, course: course._id, published: course !== hidden, slots: [] })));

    const base = '/api/advisor-courses/64-45678';
    const draft = base + '/draft-selection';
    const http = request(app);
    const as = (req, role = 'coordinator') => req.set('x-role', role);
    const termId = String(winter);
    let result = await as(http.get(base + '/advising-overview'), 'administrator');
    assert.equal(result.status, 200, result.text);
    assert.equal(result.body.data.standardAllowance, 24);
    assert.equal(result.body.data.bachelorEligibility.eligible, true);
    assert.equal((await as(http.get(base + '/advising-overview'), 'advising-student')).status, 403);

    const creates = await Promise.all([1, 2].map(() => as(http.post(draft)).send({ termId })));
    assert.ok(creates.every((res) => res.status === 200), creates.map((res) => res.text).join(' '));
    assert.equal(creates[0].body.data.schedule.id, creates[1].body.data.schedule.id);
    assert.deepEqual(creates[0].body.data.schedulingPreferences.preferences, []);
    result = await as(http.get(draft)).query({ termId });
    assert.deepEqual(result.body.data.availableNonMandatoryCourses.map((course) => course.code), [companion.code]);
    assert.equal((await as(http.post(draft + '/non-mandatory')).send({ termId, courseId: hidden._id })).status, 409);
    result = await as(http.post(draft + '/non-mandatory')).send({ termId, courseId: companion._id });
    assert.equal(result.status, 201, result.text);
    assert.equal(result.body.data.creditAllowance.totalSelectedHours, 2);
    assert.equal((await as(http.put(draft)).send({ termId })).status, 200);
    result = await as(http.get(draft)).query({ termId });
    assert.equal(result.body.data.creditAllowance.remainingHours, 22);
    result = await as(http.delete(draft + '/non-mandatory/' + companion._id)).query({ termId });
    assert.equal(result.status, 200, result.text);

    result = await as(http.put(draft + '/bachelor-project')).send({ termId, courseId: project._id });
    assert.equal(result.status, 200, result.text);
    assert.equal(result.body.data.bachelorPlanning.season, 'Winter');
    assert.equal(result.body.data.creditAllowance.totalSelectedHours, 12);
    const companions = draft + '/bachelor-project/companions';
    assert.equal((await as(http.post(companions)).send({ termId, courseIds: [wrongSeason._id] })).status, 409);
    result = await as(http.post(companions)).send({ termId, courseIds: [companion._id] });
    assert.equal(result.status, 201, result.text);
    const record = await db.collection('extrahoursrequests').findOne({ studentProfile: student });
    assert.equal(record.totalHours, 2);
    assert.equal(record.status, 'Pending Approval');
    assert.equal((await Schedule.findOne({ student, term: winter })).entries.length, 1);
    await as(http.post(draft)).send({ termId: String(spring) });
    await db.collection('extrahoursrequests').updateOne({ _id: record._id },
      { $set: { coordinatorDecision: 'approved', status: 'Paid', settlementStatus: 'paid' } });
    await applyApprovedHoursAndCourses(record, { _id: student, user, currentSemester: 8 });
    result = await as(http.get(draft)).query({ termId });
    assert.equal(result.body.data.creditAllowance.approvedExtraHours, 2);
    assert.equal(result.body.data.creditAllowance.totalSelectedHours, 14);
    assert.equal((await Schedule.findOne({ student, term: spring })).entries.length, 0);
  } finally {
    if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
