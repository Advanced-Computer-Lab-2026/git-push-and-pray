// Reqs 54-55: academic history and transcript access rules and transcript grouping.
// Route tests use test identities (no database); transcript tests use mocked models.
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import { buildTranscript, listTranscriptYears } from '../src/utils/transcript.js';

// The x-role test identity always has this id (see authMiddleware testIdentity).
const OWN_ID = '64f000000000000000000001';
const OTHER_ID = '64f0000000000000000000b2';
const recordUrls = (id) => [
  `/api/students/${id}/academic-history`,
  `/api/students/${id}/transcript-years`,
  `/api/students/${id}/transcript?year=2025/2026`,
  `/api/students/${id}/transcript/pdf?year=2025/2026`,
];

test('Reqs 54-55: an advising student gets 403 for another student\'s records on every endpoint', async () => {
  for (const url of [...recordUrls(OTHER_ID), ...recordUrls('not-an-object-id')]) {
    const response = await request(app).get(url).set('x-role', 'advising-student');
    assert.equal(response.status, 403, url);
    assert.equal(response.body.message, 'You may only view your own academic records.');
  }
});

test('Reqs 54-55: administrators and normal students cannot open academic records', async () => {
  for (const role of ['administrator', 'normal-student']) {
    for (const url of recordUrls(OWN_ID)) {
      const response = await request(app).get(url).set('x-role', role);
      assert.equal(response.status, 403, `${role} ${url}`);
    }
  }
});

test('Reqs 54-55: a malformed student id is a 404 for staff, not a server error', async () => {
  for (const role of ['advisor', 'coordinator']) {
    for (const url of recordUrls('not-an-object-id')) {
      const response = await request(app).get(url).set('x-role', role);
      assert.equal(response.status, 404, `${role} ${url}`);
    }
  }
});

// --- transcript grouping with mocked models -------------------------------------------------
const chain = (rows) => {
  const query = { populate: () => query, select: () => query, lean: async () => rows };
  return query;
};
const course = (code, creditHours = 6) => ({ _id: `id-${code}`, code, name: `${code} name`, creditHours });
const term = (season, academicYear) => ({ _id: `term-${season}-${academicYear}`, season, academicYear });

async function withRecords({ enrollments, records }, run) {
  const originals = { find: Enrollment.find, findOne: StudentProfile.findOne, recordFind: CourseRecord.find };
  Enrollment.find = () => chain(enrollments);
  StudentProfile.findOne = () => chain({ _id: 'profile-1' });
  CourseRecord.find = () => chain(records);
  try {
    return await run();
  } finally {
    Enrollment.find = originals.find;
    StudentProfile.findOne = originals.findOne;
    CourseRecord.find = originals.recordFind;
  }
}

const winter = term('Winter', '2025/2026');
const data = {
  enrollments: [
    { course: course('CSEN 301'), term: winter, grade: 'F' },
    { course: course('MATH 301'), term: winter, grade: 'A' },
    { course: course('CSEN 401'), term: term('Spring', '2025/2026'), grade: 'B' },
    { course: course('HUMA 102', 2), term: term('Summer', '2025/2026'), grade: 'B+' },
    { course: course('CSEN 102'), term: term('Winter', '2024/2025'), grade: 'A' },
  ],
  records: [
    { course: course('CSEN 301'), term: winter, attemptType: 'second-makeup', gradePercentage: 57 },
    { course: course('CSEN 301'), term: winter, attemptType: 'first-makeup', gradePercentage: 41 },
    // A regular record duplicating a completed enrollment is not listed twice.
    { course: course('MATH 301'), term: winter, attemptType: 'regular', gradePercentage: 90 },
  ],
};

test('Req 55: the transcript lists Winter, Spring, Summer, First Makeup and Second Makeup results in order', async () => {
  const transcript = await withRecords(data, () => buildTranscript('student-1', '2025/2026'));
  assert.deepEqual(transcript.map((section) => section.season), ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup']);
  assert.deepEqual(transcript[0].courses.map((c) => [c.code, c.grade]), [['CSEN 301', 'F'], ['MATH 301', 'A']]);
  assert.deepEqual(transcript[3].courses.map((c) => [c.code, c.grade]), [['CSEN 301', '41%']]);
  assert.deepEqual(transcript[4].courses.map((c) => [c.code, c.grade]), [['CSEN 301', '57%']]);
});

test('Req 55: the year selector offers every attended academic year and each year shows only its results', async () => {
  const years = await withRecords(data, () => listTranscriptYears('student-1'));
  assert.deepEqual(years, ['2024/2025', '2025/2026']);
  const older = await withRecords(data, () => buildTranscript('student-1', '2024/2025'));
  assert.deepEqual(older, [{ season: 'Winter', courses: [{ code: 'CSEN 102', name: 'CSEN 102 name', creditHours: 6, grade: 'A' }] }]);
});
