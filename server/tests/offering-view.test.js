import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import User from '../src/models/User.js';

describe(
  'Requirement 23: administrator views course offerings',
  {
    skip: !env.mongoUri && 'MONGODB_URI is required for offering integration tests.',
  },
  () => {
    before(async () => {
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName });
      }
    });

    let course;
    let term;
    let instructor;
    let otherTerm;

    beforeEach(async () => {
      const suffix = new mongoose.Types.ObjectId().toString();
      course = await Course.create({
        code: `REQ23-${suffix}`,
        name: 'Requirement 23 Test Course',
      });
      term = await AcademicTerm.create({
        academicYear: `REQ23-${suffix}`,
        season: 'Fall',
        dates: {
          termStart: '2026-09-01',
          termEnd: '2027-01-31',
          teachingStart: '2026-09-15',
          teachingEnd: '2027-01-15',
          advisingDeadline: '2026-09-10',
          normalSwapDeadline: '2026-10-01',
        },
      });
      otherTerm = await AcademicTerm.create({
        academicYear: `REQ23-OTHER-${suffix}`,
        season: 'Spring',
        dates: {
          termStart: '2027-02-01',
          termEnd: '2027-06-30',
          teachingStart: '2027-02-15',
          teachingEnd: '2027-06-15',
          advisingDeadline: '2027-02-10',
          normalSwapDeadline: '2027-03-01',
        },
      });
      instructor = await User.create({
        fullName: 'Requirement 23 Instructor',
        email: `req23-${suffix}@example.test`,
        passwordHash: 'unused-test-hash',
        role: 'advisor',
      });
    });

    afterEach(async () => {
      const offeringFilter = {
        $or: [
          ...(course ? [{ course: course._id }] : []),
          ...(term ? [{ term: term._id }] : []),
          ...(otherTerm ? [{ term: otherTerm._id }] : []),
        ],
      };
      await CourseOffering.deleteMany(offeringFilter);
      if (course) await Course.deleteOne({ _id: course._id });
      if (term) await AcademicTerm.deleteOne({ _id: term._id });
      if (otherTerm) await AcademicTerm.deleteOne({ _id: otherTerm._id });
      if (instructor) await User.deleteOne({ _id: instructor._id });
      course = undefined;
      term = undefined;
      otherTerm = undefined;
      instructor = undefined;
    });

    after(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });

    it('filters offerings by the selected term and includes complete details and slot capacity', async () => {
      await CourseOffering.create([
        {
          course: course._id,
          term: term._id,
          academicYear: term.academicYear,
          instructors: [instructor._id],
          eligibleGroups: ['CS-G1', 'DMET-Semester-2'],
          published: true,
          slots: [
            {
              componentType: 'lecture',
              groupNumber: 'L1',
              day: 'Monday',
              startTime: '09:00',
              endTime: '11:00',
              location: 'B12',
              capacity: 40,
              assignedStudentsCount: 17,
            },
            {
              componentType: 'tutorial',
              groupNumber: 'T1',
              day: 'Tuesday',
              startTime: '11:00',
              endTime: '12:00',
              location: 'C03',
              capacity: 25,
              assignedStudentsCount: 25,
            },
            {
              componentType: 'lab',
              groupNumber: 'Lab1',
              day: 'Wednesday',
              startTime: '13:00',
              endTime: '15:00',
              location: 'Lab2',
              capacity: 20,
            },
          ],
        },
        {
          course: course._id,
          term: otherTerm._id,
          academicYear: otherTerm.academicYear,
          published: false,
          slots: [],
        },
      ]);

      const response = await request(app)
        .get(`/api/offerings?term=${term._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data.length, 1);

      const [offering] = response.body.data;
      assert.equal(offering.course.code, course.code);
      assert.equal(offering.term.academicYear, term.academicYear);
      assert.equal(offering.term.season, 'Fall');
      assert.equal(offering.instructors[0].fullName, instructor.fullName);
      assert.deepEqual(offering.eligibleGroups, ['CS-G1', 'DMET-Semester-2']);
      assert.equal(offering.published, true);
      assert.deepEqual(
        offering.slots.map(({ componentType, groupNumber, remainingCapacity }) => ({
          componentType,
          groupNumber,
          remainingCapacity,
        })),
        [
          { componentType: 'lecture', groupNumber: 'L1', remainingCapacity: 23 },
          { componentType: 'tutorial', groupNumber: 'T1', remainingCapacity: 0 },
          { componentType: 'lab', groupNumber: 'Lab1', remainingCapacity: 20 },
        ],
      );
    });

    it('returns the selected offering with its populated course, term, instructor, and slots', async () => {
      const [offering] = await CourseOffering.create([
        {
          course: course._id,
          term: term._id,
          instructors: [instructor._id],
          published: false,
          slots: [
            {
              componentType: 'lecture',
              groupNumber: 'L2',
              day: 'Thursday',
              startTime: '10:00',
              endTime: '12:00',
              location: 'A10',
              capacity: 30,
              assignedStudentsCount: 8,
            },
          ],
        },
      ]);

      const response = await request(app)
        .get(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.data._id, offering._id.toString());
      assert.equal(response.body.data.published, false);
      assert.equal(response.body.data.slots[0].remainingCapacity, 22);
      assert.equal(response.body.data.slots[0].location, 'A10');
      assert.equal(response.body.data.course.code, course.code);
      assert.equal(response.body.data.term.academicYear, term.academicYear);
      assert.equal(response.body.data.instructors[0].fullName, instructor.fullName);
    });

    it('requires an administrator role to view offerings', async () => {
      const response = await request(app).get('/api/offerings');
      assert.equal(response.status, 401);

      const nonAdminResponse = await request(app)
        .get('/api/offerings')
        .set('x-role', 'normal-student');
      assert.equal(nonAdminResponse.status, 403);
    });

    it('rejects malformed term and offering IDs and reports missing offerings', async () => {
      const response = await request(app)
        .get('/api/offerings?term=not-an-id')
        .set('x-role', 'administrator');
      assert.equal(response.status, 400);

      const badIdResponse = await request(app)
        .get('/api/offerings/not-an-id')
        .set('x-role', 'administrator');
      assert.equal(badIdResponse.status, 400);

      const missingResponse = await request(app)
        .get(`/api/offerings/${new mongoose.Types.ObjectId()}`)
        .set('x-role', 'administrator');
      assert.equal(missingResponse.status, 404);
    });
  },
);
