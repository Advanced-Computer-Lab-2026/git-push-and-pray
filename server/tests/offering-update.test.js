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
  'Requirement 25: administrator updates course offerings and slots',
  {
    skip: !env.mongoUri && 'MONGODB_URI is required for offering integration tests.',
  },
  () => {
    let course;
    let secondCourse;
    let term;
    let instructor;
    let secondInstructor;
    let offering;
    let relatedOfferingIds;

    before(async () => {
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName });
      }
    });

    beforeEach(async () => {
      relatedOfferingIds = [];
      const suffix = new mongoose.Types.ObjectId().toString();

      course = await Course.create({
        code: `REQ25-${suffix}`,
        name: 'Requirement 25 Test Course',
      });
      secondCourse = await Course.create({
        code: `REQ25B-${suffix}`,
        name: 'Requirement 25 Conflict Course',
      });
      term = await AcademicTerm.create({
        academicYear: `REQ25-${suffix}`,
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
      instructor = await User.create({
        fullName: 'Requirement 25 Instructor',
        email: `req25-${suffix}@example.test`,
        passwordHash: 'unused-test-hash',
        role: 'advisor',
      });
      secondInstructor = await User.create({
        fullName: 'Requirement 25 Second Instructor',
        email: `req25-second-${suffix}@example.test`,
        passwordHash: 'unused-test-hash',
        role: 'advisor',
      });
      offering = await CourseOffering.create({
        course: course._id,
        term: term._id,
        academicYear: term.academicYear,
        instructors: [instructor._id],
        eligibleGroups: ['CS-Semester-1'],
        published: false,
        slots: [
          {
            componentType: 'lecture',
            groupNumber: 'L1',
            day: 'Monday',
            startTime: '09:00',
            endTime: '10:00',
            location: 'Room A',
            capacity: 30,
            assignedStudentsCount: 12,
          },
          {
            componentType: 'tutorial',
            groupNumber: 'T1',
            day: 'Tuesday',
            startTime: '11:00',
            endTime: '12:00',
            location: 'Room B',
            capacity: 20,
            assignedStudentsCount: 4,
          },
        ],
      });
    });

    afterEach(async () => {
      await CourseOffering.deleteMany({
        $or: [{ _id: offering?._id }, { _id: { $in: relatedOfferingIds } }],
      });
      if (course) await Course.deleteOne({ _id: course._id });
      if (secondCourse) await Course.deleteOne({ _id: secondCourse._id });
      if (term) await AcademicTerm.deleteOne({ _id: term._id });
      if (instructor) await User.deleteOne({ _id: instructor._id });
      if (secondInstructor) await User.deleteOne({ _id: secondInstructor._id });
    });

    after(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });

    async function createOtherOffering(slotOverrides = {}, instructorIds = [secondInstructor._id]) {
      const [otherOffering] = await CourseOffering.create([
        {
          course: secondCourse._id,
          term: term._id,
          academicYear: term.academicYear,
          instructors: instructorIds,
          slots: [
            {
              componentType: 'lecture',
              groupNumber: 'L1',
              day: 'Monday',
              startTime: '13:00',
              endTime: '14:00',
              location: 'Room C',
              capacity: 30,
              ...slotOverrides,
            },
          ],
        },
      ]);
      relatedOfferingIds.push(otherOffering._id);
      return otherOffering;
    }

    it('updates course-offering metadata without replacing its slots', async () => {
      const response = await request(app)
        .put(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator')
        .send({
          instructors: [secondInstructor._id.toString()],
          eligibleGroups: ['CS-Semester-2', 'DMET-Semester-2'],
          published: true,
        });

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data.instructors[0]._id, secondInstructor._id.toString());
      assert.deepEqual(response.body.data.eligibleGroups, ['CS-Semester-2', 'DMET-Semester-2']);
      assert.equal(response.body.data.published, true);
      assert.equal(response.body.data.slots.length, 2);
    });

    it('lists offerings by term and provides populated offering and form-option data', async () => {
      const listResponse = await request(app)
        .get(`/api/offerings?term=${term._id}`)
        .set('x-role', 'administrator');
      assert.equal(listResponse.status, 200);
      assert.equal(listResponse.body.data.length, 1);
      assert.equal(listResponse.body.data[0].course.code, course.code);

      const detailsResponse = await request(app)
        .get(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');
      assert.equal(detailsResponse.status, 200);
      assert.equal(detailsResponse.body.data.slots[0].remainingCapacity, 18);

      const optionsResponse = await request(app)
        .get('/api/offerings/form-options')
        .set('x-role', 'administrator');
      assert.equal(optionsResponse.status, 200);
      assert.ok(
        optionsResponse.body.data.courses.some((option) => option._id === course._id.toString()),
      );
      assert.ok(
        optionsResponse.body.data.terms.some((option) => option._id === term._id.toString()),
      );
      assert.ok(
        optionsResponse.body.data.instructors.some(
          (option) => option._id === instructor._id.toString(),
        ),
      );
    });

    it('updates a single slot and returns its calculated remaining capacity', async () => {
      const slot = offering.slots[0];
      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${slot._id}`)
        .set('x-role', 'administrator')
        .send({
          componentType: 'lab',
          groupNumber: 'Lab2',
          day: 'Wednesday',
          startTime: '14:00',
          endTime: '16:00',
          room: 'Lab 4',
          maxCapacity: 25,
        });

      assert.equal(response.status, 200);
      const updatedSlot = response.body.data.slots.find((item) => item._id === slot._id.toString());
      assert.equal(updatedSlot.componentType, 'lab');
      assert.equal(updatedSlot.groupNumber, 'Lab2');
      assert.equal(updatedSlot.location, 'Lab 4');
      assert.equal(updatedSlot.capacity, 25);
      assert.equal(updatedSlot.assignedStudentsCount, 12);
      assert.equal(updatedSlot.remainingCapacity, 13);
    });

    it('rejects a capacity lower than assigned students and leaves the slot unchanged', async () => {
      const slot = offering.slots[0];
      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${slot._id}`)
        .set('x-role', 'administrator')
        .send({ capacity: 11 });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /assigned students/i);

      const unchanged = await CourseOffering.findById(offering._id);
      assert.equal(unchanged.slots.id(slot._id).capacity, 30);
    });

    it('rejects invalid slot times and system-managed assigned-student counts', async () => {
      const slot = offering.slots[0];
      const invalidTimes = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${slot._id}`)
        .set('x-role', 'administrator')
        .send({ startTime: '10:00', endTime: '09:00' });
      assert.equal(invalidTimes.status, 400);

      const assignedCount = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${slot._id}`)
        .set('x-role', 'administrator')
        .send({ assignedStudentsCount: 0 });
      assert.equal(assignedCount.status, 400);
    });

    it('rejects a room conflict with another offering in the same term', async () => {
      await createOtherOffering({
        day: 'Monday',
        startTime: '09:30',
        endTime: '10:30',
        location: 'room a',
      });

      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${offering.slots[0]._id}`)
        .set('x-role', 'administrator')
        .send({ startTime: '09:15', endTime: '10:15' });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /room.*booked/i);
    });

    it('rejects an instructor conflict with another offering in the same term', async () => {
      await createOtherOffering(
        {
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'Room C',
        },
        [instructor._id],
      );

      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${offering.slots[0]._id}`)
        .set('x-role', 'administrator')
        .send({ startTime: '09:15', endTime: '10:15' });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /instructor.*overlapping/i);
    });

    it('ignores stale instructor references when checking conflicts between offerings', async () => {
      const staleInstructorId = new mongoose.Types.ObjectId();
      await CourseOffering.updateOne(
        { _id: offering._id },
        { $set: { instructors: [staleInstructorId] } },
      );
      await createOtherOffering(
        {
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'Room C',
        },
        [staleInstructorId],
      );

      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${offering.slots[0]._id}`)
        .set('x-role', 'administrator')
        .send({ startTime: '09:15', endTime: '10:15' });

      assert.equal(response.status, 200);
    });

    it('rejects changing offering instructors when it creates a timetable conflict', async () => {
      await createOtherOffering(
        {
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'Room C',
        },
        [secondInstructor._id],
      );

      const response = await request(app)
        .put(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator')
        .send({ instructors: [secondInstructor._id.toString()] });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /instructor.*overlapping/i);
    });

    it('rejects an internal room conflict between groups of the same offering', async () => {
      const secondSlot = offering.slots[1];
      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${secondSlot._id}`)
        .set('x-role', 'administrator')
        .send({
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'room a',
        });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /room.*booked/i);
    });

    it('allows overlapping groups of the same offering in different rooms (parallel groups)', async () => {
      // Instructors are assigned to the whole offering, so parallel groups of one offering are allowed;
      // instructor overlaps are checked against other offerings in the term.
      const secondSlot = offering.slots[1];
      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${secondSlot._id}`)
        .set('x-role', 'administrator')
        .send({
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'Room D',
        });

      assert.equal(response.status, 200, response.text);
    });

    it('ignores stale instructor references when checking groups in one offering', async () => {
      await CourseOffering.updateOne(
        { _id: offering._id },
        { $set: { instructors: [new mongoose.Types.ObjectId()] } },
      );
      const secondSlot = offering.slots[1];

      const response = await request(app)
        .put(`/api/offerings/${offering._id}/slots/${secondSlot._id}`)
        .set('x-role', 'administrator')
        .send({
          day: 'Monday',
          startTime: '09:30',
          endTime: '09:45',
          location: 'Room D',
        });

      assert.equal(response.status, 200);
    });

    it('rejects changing a course to one already offered in the same term', async () => {
      await createOtherOffering();

      const response = await request(app)
        .put(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator')
        .send({ course: secondCourse._id.toString() });

      assert.equal(response.status, 409);
      assert.match(response.body.message, /already exists/i);
    });

    it('requires administrator authorization and rejects invalid resource IDs', async () => {
      const noAuth = await request(app)
        .put(`/api/offerings/${offering._id}`)
        .send({ published: true });
      assert.equal(noAuth.status, 401);

      const nonAdmin = await request(app)
        .put(`/api/offerings/${offering._id}`)
        .set('x-role', 'normal-student')
        .send({ published: true });
      assert.equal(nonAdmin.status, 403);

      const invalidId = await request(app)
        .put('/api/offerings/not-an-id')
        .set('x-role', 'administrator')
        .send({ published: true });
      assert.equal(invalidId.status, 400);
    });
  },
);
