import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';

describe(
  'Requirement 26: administrator deletes course offerings and slots',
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
        await mongoose.connect(env.mongoUri);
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
