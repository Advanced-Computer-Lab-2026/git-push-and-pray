import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import CourseAttendance from '../src/models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { getMandatoryCourseCandidates } from '../src/services/view_advisor_failed_unattended_courses_service.js';

test('validates explicit mandatory reasons on course records', async () => {
  const id = new mongoose.Types.ObjectId();
  const courseRecord = new CourseRecord({
    student: id,
    course: id,
    term: id,
    mandatoryReasons: ['failed', 'unattended'],
  });
  const attendance = new CourseAttendance({
    courseRecord: id,
    sessionKey: 'week-1-lecture',
    sessionDate: '2026-09-01',
    componentType: 'lecture',
    attended: false,
  });

  await Promise.all([courseRecord.validate(), attendance.validate()]);
  await assert.rejects(
    new CourseRecord({
      student: id,
      course: id,
      term: id,
      mandatoryReasons: ['low-attendance'],
    }).validate(),
  );
  await assert.rejects(
    new CourseAttendance({
      courseRecord: id,
      sessionKey: 'week-1-lecture',
      sessionDate: '2026-09-01',
    }).validate(),
  );
});

test('returns candidates based on MongoDB mandatory reasons without calculating percentages', async (t) => {
  const originals = {
    connectionReadyState: mongoose.connection.readyState,
    findStudent: StudentProfile.findOne,
    findRecords: CourseRecord.find,
    findAttendance: CourseAttendance.find,
  };
  t.after(() => {
    mongoose.connection.readyState = originals.connectionReadyState;
    StudentProfile.findOne = originals.findStudent;
    CourseRecord.find = originals.findRecords;
    CourseAttendance.find = originals.findAttendance;
  });

  mongoose.connection.readyState = 1;
  const profileId = new mongoose.Types.ObjectId();
  const failedCourseId = new mongoose.Types.ObjectId();
  const unattendedCourseId = new mongoose.Types.ObjectId();
  const term = { _id: new mongoose.Types.ObjectId(), season: 'Winter', academicYear: '2026/2027' };
  const failedCourse = { _id: failedCourseId, code: 'CSEN 102', name: 'Introduction to Computer Science' };
  const unattendedCourse = { _id: unattendedCourseId, code: 'MATH 103', name: 'Maths' };
  StudentProfile.findOne = () => ({
    populate() { return this; },
    lean: async () => ({
      _id: profileId,
      studentId: '64-12345',
      user: { role: 'advising-student' },
    }),
  });
  CourseRecord.find = () => ({
    populate() { return this; },
    lean: async () => [
      { course: failedCourse, term, attemptType: 'regular', mandatoryReasons: ['failed'] },
      { course: unattendedCourse, term, attemptType: 'regular', mandatoryReasons: ['unattended'] },
      { course: { _id: new mongoose.Types.ObjectId(), code: 'CSEN 202', name: 'Programming' }, term, mandatoryReasons: [] },
    ],
  });
  CourseAttendance.find = () => {
    throw new Error('Candidate lookup must not calculate reasons from attendance sessions.');
  };

  const result = await getMandatoryCourseCandidates('64-12345');

  assert.deepEqual(
    result.mandatoryCourseCandidates.map((candidate) => [candidate.code, candidate.mandatoryReasons]),
    [
      ['CSEN 102', ['failed']],
      ['MATH 103', ['unattended']],
    ],
  );
});

test('does not return candidates for a non-advising student', async (t) => {
  const originalReadyState = mongoose.connection.readyState;
  const originalFindStudent = StudentProfile.findOne;
  t.after(() => {
    mongoose.connection.readyState = originalReadyState;
    StudentProfile.findOne = originalFindStudent;
  });

  mongoose.connection.readyState = 1;
  StudentProfile.findOne = () => ({
    populate() { return this; },
    lean: async () => ({
      _id: new mongoose.Types.ObjectId(),
      studentId: '64-12345',
      user: { role: 'normal-student' },
    }),
  });

  await assert.rejects(
    getMandatoryCourseCandidates('64-12345'),
    { message: 'Advising student not found.' },
  );
});

test('finds an advising student using the linked User ID', async (t) => {
  const originals = {
    connectionReadyState: mongoose.connection.readyState,
    findStudent: StudentProfile.findOne,
    findRecords: CourseRecord.find,
    findAttendance: CourseAttendance.find,
  };
  t.after(() => {
    mongoose.connection.readyState = originals.connectionReadyState;
    StudentProfile.findOne = originals.findStudent;
    CourseRecord.find = originals.findRecords;
    CourseAttendance.find = originals.findAttendance;
  });

  mongoose.connection.readyState = 1;
  const userId = new mongoose.Types.ObjectId();
  const profileId = new mongoose.Types.ObjectId();
  let queriedFilter;
  StudentProfile.findOne = (filter) => {
    queriedFilter = filter;
    return {
      populate() { return this; },
      lean: async () => ({
        _id: profileId,
        studentId: '64-12345',
        user: { role: 'advising-student' },
      }),
    };
  };
  CourseRecord.find = () => ({
    populate() { return this; },
    lean: async () => [],
  });

  const result = await getMandatoryCourseCandidates(String(userId));

  assert.deepEqual(queriedFilter, {
    $or: [{ _id: String(userId) }, { user: String(userId) }],
  });
  assert.equal(result.student.studentId, '64-12345');
  assert.deepEqual(result.mandatoryCourseCandidates, []);
});
