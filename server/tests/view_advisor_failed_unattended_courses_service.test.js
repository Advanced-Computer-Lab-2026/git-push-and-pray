import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import CourseAttendance from '../src/models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import { classifyCourseRecord } from '../src/services/view_advisor_failed_unattended_courses_service.js';

test('classifies a course as unattended below 70 percent attendance', () => {
  assert.deepEqual(
    classifyCourseRecord({
      attendedSessions: 6,
      totalSessions: 10,
      gradePercentage: 70,
    }),
    { attendancePercentage: 60, mandatoryReasons: ['unattended'] },
  );
});

test('does not classify exactly 70 percent attendance as unattended', () => {
  assert.deepEqual(
    classifyCourseRecord({
      attendedSessions: 7,
      totalSessions: 10,
      gradePercentage: 50,
    }),
    { attendancePercentage: 70, mandatoryReasons: [] },
  );
});

test('classifies a course as failed below 50 percent even with sufficient attendance', () => {
  assert.deepEqual(
    classifyCourseRecord({
      attendedSessions: 10,
      totalSessions: 10,
      gradePercentage: 49,
    }),
    { attendancePercentage: 100, mandatoryReasons: ['failed'] },
  );
});

test('does not classify a course with no recorded sessions as unattended', () => {
  assert.deepEqual(
    classifyCourseRecord({
      attendedSessions: 0,
      totalSessions: 0,
      gradePercentage: 49,
    }),
    { attendancePercentage: null, mandatoryReasons: ['failed'] },
  );
});

test('validates course records and individual attendance sessions', async () => {
  const id = new mongoose.Types.ObjectId();
  const courseRecord = new CourseRecord({
    student: id,
    course: id,
    term: id,
    gradePercentage: 49,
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
    new CourseAttendance({
      courseRecord: id,
      sessionKey: 'week-1-lecture',
      sessionDate: '2026-09-01',
    }).validate(),
  );
});
