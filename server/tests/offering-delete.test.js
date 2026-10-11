import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';

describe(
  'Requirements 26 and 27: administrator manages course offerings',
  {
    skip: !env.mongoUri && 'MONGODB_URI is required for offering integration tests.',
  },
  () => {
    let course;
    let term;
    let offering;
    let slotId;
    let studentId;
    let createdScheduleIds;

    before(async () => {
      if (mongoose.connection.readyState === 0) {
        await connectDatabase();
      }
    });

    beforeEach(async () => {
      createdScheduleIds = [];
      const suffix = new mongoose.Types.ObjectId().toString();
      studentId = new mongoose.Types.ObjectId();

      course = await Course.create({
        code: `REQ26-${suffix}`,
        name: 'Requirement 26 Test Course',
      });
      term = await AcademicTerm.create({
        academicYear: `REQ26-${suffix}`,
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
      offering = await CourseOffering.create({
        course: course._id,
        term: term._id,
        academicYear: term.academicYear,
        instructors: [],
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
            assignedStudentsCount: 0,
          },
          {
            componentType: 'tutorial',
            groupNumber: 'T1',
            day: 'Tuesday',
            startTime: '11:00',
            endTime: '12:00',
            location: 'Room B',
            capacity: 20,
            assignedStudentsCount: 0,
          },
        ],
      });
      slotId = offering.slots[0]._id;
    });

    afterEach(async () => {
      await Schedule.deleteMany({ _id: { $in: createdScheduleIds } });
      if (offering) await CourseOffering.deleteOne({ _id: offering._id });
      if (course) await Course.deleteOne({ _id: course._id });
      if (term) await AcademicTerm.deleteOne({ _id: term._id });
    });

    after(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });

    async function addScheduleEntry(entries) {
      const schedule = await Schedule.create({
        student: studentId,
        term: term._id,
        status: 'draft',
        entries,
      });
      createdScheduleIds.push(schedule._id);
      return schedule;
    }

    it('creates a course offering with an unassigned lecture, tutorial, and lab slot', async () => {
      const creationCourse = await Course.create({
        code: `REQ26-CREATE-${new mongoose.Types.ObjectId().toString()}`,
        name: 'Requirement 26 Creation Test Course',
      });

      try {
        const response = await request(app)
          .post('/api/offerings')
          .set('x-role', 'administrator')
          .send({
            course: creationCourse._id.toString(),
            term: term._id.toString(),
            eligibleGroups: ['MET-Semester-1'],
            published: false,
            slots: [
              {
                componentType: 'lecture',
                groupNumber: 'L2',
                day: 'Monday',
                startTime: '09:00',
                endTime: '10:00',
                location: 'Room C',
                capacity: 40,
              },
              {
                componentType: 'tutorial',
                groupNumber: 'T2',
                day: 'Tuesday',
                startTime: '11:00',
                endTime: '12:00',
                location: 'Room D',
                capacity: 25,
              },
              {
                componentType: 'lab',
                groupNumber: 'B2',
                day: 'Wednesday',
                startTime: '13:00',
                endTime: '14:00',
                location: 'Lab 2',
                capacity: 20,
              },
            ],
          });

        assert.equal(response.status, 201);
        assert.equal(response.body.data.course.code, creationCourse.code);
        assert.equal(response.body.data.term._id, term._id.toString());
        assert.deepEqual(
          response.body.data.slots.map((slot) => slot.componentType),
          ['lecture', 'tutorial', 'lab'],
        );
        assert.ok(response.body.data.slots.every((slot) => slot.assignedStudentsCount === 0));
      } finally {
        await CourseOffering.deleteOne({ course: creationCourse._id });
        await Course.deleteOne({ _id: creationCourse._id });
      }
    });

    it('requires at least one valid group when creating an offering', async () => {
      const response = await request(app)
        .post('/api/offerings')
        .set('x-role', 'administrator')
        .send({ course: course._id, term: term._id, slots: [] });

      assert.equal(response.status, 400);
      assert.match(response.body.message, /at least one/i);
    });

    it('lists offerings for the selected term with populated course details', async () => {
      const response = await request(app)
        .get(`/api/offerings?term=${term._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data.length, 1);
      assert.equal(response.body.data[0]._id, offering._id.toString());
      assert.equal(response.body.data[0].course.code, course.code);
      assert.equal(response.body.data[0].slots[0].remainingCapacity, 30);
    });

    it('returns offering details with populated academic term and slots', async () => {
      const response = await request(app)
        .get(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data._id, offering._id.toString());
      assert.equal(response.body.data.term.season, 'Fall');
      assert.equal(response.body.data.slots.length, 2);
    });

    it('publishes and unpublishes an offering when no active or processed schedule uses it', async () => {
      const published = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .set('x-role', 'administrator')
        .send({ published: true });

      assert.equal(published.status, 200);
      assert.equal(published.body.data.published, true);

      const unpublished = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .set('x-role', 'administrator')
        .send({ published: false });

      assert.equal(unpublished.status, 200);
      assert.equal(unpublished.body.data.published, false);
    });

    for (const scheduleStatus of ['active', 'processed']) {
      const article = scheduleStatus === 'active' ? 'an' : 'a';
      it(`blocks unpublishing when an offering is used by ${article} ${scheduleStatus} schedule`, async () => {
        offering.published = true;
        await offering.save();
        const schedule = await addScheduleEntry({
          courseOffering: offering._id,
          assignedSlots: [slotId],
        });
        schedule.status = scheduleStatus;
        await schedule.save();

        const response = await request(app)
          .patch(`/api/offerings/${offering._id}/publication`)
          .set('x-role', 'administrator')
          .send({ published: false });

        assert.equal(response.status, 409);
        assert.match(response.body.message, /active or processed schedule/i);
        assert.equal((await CourseOffering.findById(offering._id)).published, true);
      });
    }

    it('allows unpublishing when the offering appears only in draft schedules', async () => {
      offering.published = true;
      await offering.save();
      await addScheduleEntry({
        courseOffering: offering._id,
        assignedSlots: [slotId],
      });

      const response = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .set('x-role', 'administrator')
        .send({ published: false });

      assert.equal(response.status, 200);
      assert.equal(response.body.data.published, false);
    });

    it('returns only published offerings to authenticated schedule workflows', async () => {
      const normalStudentResponse = await request(app)
        .get(`/api/offerings/published?term=${term._id}`)
        .set('x-role', 'normal-student');

      assert.equal(normalStudentResponse.status, 200);
      assert.deepEqual(normalStudentResponse.body.data, []);

      offering.published = true;
      await offering.save();

      const publishedResponse = await request(app)
        .get(`/api/offerings/published?term=${term._id}`)
        .set('x-role', 'normal-student');

      assert.equal(publishedResponse.status, 200);
      assert.equal(publishedResponse.body.data.length, 1);
      assert.equal(publishedResponse.body.data[0]._id, offering._id.toString());
      assert.equal(publishedResponse.body.data[0].published, true);
    });

    it('requires administrator access and a boolean publication status', async () => {
      const unauthenticated = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .send({ published: true });
      assert.equal(unauthenticated.status, 401);

      const nonAdmin = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .set('x-role', 'normal-student')
        .send({ published: true });
      assert.equal(nonAdmin.status, 403);

      const invalidStatus = await request(app)
        .patch(`/api/offerings/${offering._id}/publication`)
        .set('x-role', 'administrator')
        .send({ published: 'false' });
      assert.equal(invalidStatus.status, 400);

      const invalidId = await request(app)
        .patch('/api/offerings/not-an-id/publication')
        .set('x-role', 'administrator')
        .send({ published: true });
      assert.equal(invalidId.status, 400);
    });

    it('deletes an unassigned teaching slot while preserving the other slots', async () => {
      const response = await request(app)
        .delete(`/api/offerings/${offering._id}/slots/${slotId}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data.offeringId, offering._id.toString());
      assert.equal(response.body.data.slotId, slotId.toString());

      const updatedOffering = await CourseOffering.findById(offering._id);
      assert.equal(updatedOffering.slots.length, 1);
      assert.equal(updatedOffering.slots[0].componentType, 'tutorial');
    });

    it('deletes an offering with no assigned students or schedule references', async () => {
      const response = await request(app)
        .delete(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
      assert.equal(response.body.data.id, offering._id.toString());
      assert.equal(await CourseOffering.exists({ _id: offering._id }), null);
    });

    it('blocks deleting an offering when any slot reports assigned students', async () => {
      offering.slots[1].assignedStudentsCount = 1;
      await offering.save();

      const response = await request(app)
        .delete(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 409);
      assert.match(response.body.message, /assigned students/i);
      assert.ok(await CourseOffering.exists({ _id: offering._id }));
    });

    it('blocks deleting an offering referenced by a student schedule', async () => {
      await addScheduleEntry({
        courseOffering: offering._id,
        assignedSlots: [slotId],
      });

      const response = await request(app)
        .delete(`/api/offerings/${offering._id}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 409);
      assert.match(response.body.message, /schedules/i);
      assert.ok(await CourseOffering.exists({ _id: offering._id }));
    });

    it('blocks deleting a slot while its assigned-student count is nonzero', async () => {
      offering.slots[0].assignedStudentsCount = 1;
      await offering.save();

      const response = await request(app)
        .delete(`/api/offerings/${offering._id}/slots/${slotId}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 409);
      assert.match(response.body.message, /assigned students/i);

      const unchanged = await CourseOffering.findById(offering._id);
      assert.ok(unchanged.slots.id(slotId));
    });

    it('blocks deleting a slot referenced by a student schedule even if its counter is zero', async () => {
      await addScheduleEntry({
        courseOffering: offering._id,
        assignedSlots: [slotId],
      });

      const response = await request(app)
        .delete(`/api/offerings/${offering._id}/slots/${slotId}`)
        .set('x-role', 'administrator');

      assert.equal(response.status, 409);
      assert.match(response.body.message, /schedules/i);

      const unchanged = await CourseOffering.findById(offering._id);
      assert.ok(unchanged.slots.id(slotId));
    });

    it('requires administrator access and validates offering and slot IDs', async () => {
      const unauthenticated = await request(app).delete(`/api/offerings/${offering._id}`);
      assert.equal(unauthenticated.status, 401);

      const nonAdmin = await request(app)
        .delete(`/api/offerings/${offering._id}`)
        .set('x-role', 'normal-student');
      assert.equal(nonAdmin.status, 403);

      const invalidOfferingId = await request(app)
        .delete('/api/offerings/not-an-id')
        .set('x-role', 'administrator');
      assert.equal(invalidOfferingId.status, 400);

      const invalidSlotId = await request(app)
        .delete(`/api/offerings/${offering._id}/slots/not-an-id`)
        .set('x-role', 'administrator');
      assert.equal(invalidSlotId.status, 400);
    });

    it('returns not found for unknown offerings and slots', async () => {
      const missingOffering = new mongoose.Types.ObjectId();
      const unknownOfferingResponse = await request(app)
        .delete(`/api/offerings/${missingOffering}`)
        .set('x-role', 'administrator');
      assert.equal(unknownOfferingResponse.status, 404);

      const unknownSlotResponse = await request(app)
        .delete(`/api/offerings/${offering._id}/slots/${new mongoose.Types.ObjectId()}`)
        .set('x-role', 'administrator');
      assert.equal(unknownSlotResponse.status, 404);
    });
  },
);
