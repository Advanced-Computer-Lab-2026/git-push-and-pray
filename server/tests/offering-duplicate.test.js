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
  'Requirement 24: administrator duplicates course offerings',
  {
    skip: !env.mongoUri && 'MONGODB_URI is required for offering integration tests.',
  },
  () => {
    let sourceTerm;
    let targetTerm;
    let earlierTargetTerm;
    let course;
    let skippedCourse;
    let instructor;

    before(async () => {
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName });
      }
    });

    beforeEach(async () => {
      const suffix = new mongoose.Types.ObjectId().toString();
      sourceTerm = await AcademicTerm.create({
        academicYear: `REQ24-SOURCE-${suffix}`,
        season: 'Winter',
        dates: { termStart: '2025-01-01' },
      });
      targetTerm = await AcademicTerm.create({
        academicYear: `REQ24-TARGET-${suffix}`,
        season: 'Fall',
        dates: { termStart: '2026-09-01' },
      });
      earlierTargetTerm = await AcademicTerm.create({
        academicYear: `REQ24-EARLIER-${suffix}`,
        season: 'Spring',
        dates: { termStart: '2024-02-01' },
      });
      course = await Course.create({
        code: `REQ24-${suffix}`,
        name: 'Requirement 24 Copy Test Course',
      });
      skippedCourse = await Course.create({
        code: `REQ24-SKIP-${suffix}`,
        name: 'Requirement 24 Existing Target Course',
      });
      instructor = await User.create({
        fullName: 'Requirement 24 Instructor',
        email: `req24-${suffix}@example.test`,
        passwordHash: 'unused-test-hash',
        role: 'advisor',
      });
    });

    afterEach(async () => {
      if (sourceTerm && targetTerm && earlierTargetTerm) {
        await CourseOffering.deleteMany({
          term: { $in: [sourceTerm._id, targetTerm._id, earlierTargetTerm._id] },
        });
      }
      if (course) await Course.deleteOne({ _id: course._id });
      if (skippedCourse) await Course.deleteOne({ _id: skippedCourse._id });
      if (sourceTerm) await AcademicTerm.deleteOne({ _id: sourceTerm._id });
      if (targetTerm) await AcademicTerm.deleteOne({ _id: targetTerm._id });
      if (earlierTargetTerm) await AcademicTerm.deleteOne({ _id: earlierTargetTerm._id });
      if (instructor) await User.deleteOne({ _id: instructor._id });
    });

    after(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });

    async function createSourceOffering(overrides = {}) {
      return CourseOffering.create({
        course: course._id,
        term: sourceTerm._id,
        academicYear: sourceTerm.academicYear,
        instructors: [instructor._id],
        eligibleGroups: ['CS-Semester-3', 'DMET-Semester-3'],
        published: true,
        slots: [
          {
            componentType: 'lecture',
            groupNumber: 'L1',
            day: 'Monday',
            startTime: '09:00',
            endTime: '10:00',
            location: 'Room A',
            capacity: 40,
            assignedStudentsCount: 12,
          },
          {
            componentType: 'tutorial',
            groupNumber: 'T1',
            day: 'Tuesday',
            startTime: '11:00',
            endTime: '12:00',
            location: 'Room B',
            capacity: 25,
            assignedStudentsCount: 7,
          },
          {
            componentType: 'lab',
            groupNumber: 'Lab1',
            day: 'Wednesday',
            startTime: '13:00',
            endTime: '14:00',
            location: 'Lab C',
            capacity: 20,
            assignedStudentsCount: 5,
          },
        ],
        ...overrides,
      });
    }

    async function duplicate(sourceTermId = sourceTerm._id, targetTermId = targetTerm._id, role = 'administrator') {
      return request(app)
        .post('/api/offerings/duplicate')
        .set('x-role', role)
        .send({ sourceTermId: String(sourceTermId), targetTermId: String(targetTermId) });
    }

    it('copies offering details and slots as an unpublished draft with fresh unassigned slots', async () => {
      const sourceOffering = await createSourceOffering();

      const response = await duplicate();

      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data.summary, { created: 1, skipped: 0, conflicted: 0 });
      assert.equal(response.body.data.createdOfferings[0].courseCode, course.code);

      const copied = await CourseOffering.findOne({ course: course._id, term: targetTerm._id });
      assert.ok(copied);
      assert.notEqual(copied._id.toString(), sourceOffering._id.toString());
      assert.equal(copied.academicYear, targetTerm.academicYear);
      assert.deepEqual(copied.instructors.map(String), [instructor._id.toString()]);
      assert.deepEqual(copied.eligibleGroups, ['CS-Semester-3', 'DMET-Semester-3']);
      assert.equal(copied.published, false);
      assert.equal(copied.slots.length, 3);

      for (const [index, slot] of copied.slots.entries()) {
        assert.notEqual(slot._id.toString(), sourceOffering.slots[index]._id.toString());
        assert.equal(slot.assignedStudentsCount, 0);
        assert.equal(slot.remainingCapacity, slot.capacity);
        assert.equal(slot.componentType, sourceOffering.slots[index].componentType);
        assert.equal(slot.groupNumber, sourceOffering.slots[index].groupNumber);
        assert.equal(slot.day, sourceOffering.slots[index].day);
        assert.equal(slot.startTime, sourceOffering.slots[index].startTime);
        assert.equal(slot.endTime, sourceOffering.slots[index].endTime);
        assert.equal(slot.location, sourceOffering.slots[index].location);
        assert.equal(slot.capacity, sourceOffering.slots[index].capacity);
      }
    });

    it('skips a course already offered in the target term without overwriting it', async () => {
      await createSourceOffering({ course: skippedCourse._id });
      const existing = await CourseOffering.create({
        course: skippedCourse._id,
        term: targetTerm._id,
        academicYear: targetTerm.academicYear,
        published: true,
        eligibleGroups: ['Existing-Group'],
        slots: [{
          componentType: 'lecture',
          groupNumber: 'Existing',
          day: 'Friday',
          startTime: '09:00',
          endTime: '10:00',
          location: 'Existing Room',
          capacity: 15,
        }],
      });

      const response = await duplicate();

      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data.summary, { created: 0, skipped: 1, conflicted: 0 });
      const unchanged = await CourseOffering.findById(existing._id);
      assert.equal(unchanged.published, true);
      assert.deepEqual(unchanged.eligibleGroups, ['Existing-Group']);
      assert.equal(unchanged.slots[0].groupNumber, 'Existing');
    });

    it('creates drafts and reports overlapping room and instructor conflicts', async () => {
      await createSourceOffering({
        slots: [{
          componentType: 'lecture',
          groupNumber: 'L1',
          day: 'Monday',
          startTime: '09:00',
          endTime: '10:00',
          location: 'Room A',
          capacity: 40,
        }],
      });
      await CourseOffering.create({
        course: skippedCourse._id,
        term: targetTerm._id,
        academicYear: targetTerm.academicYear,
        instructors: [instructor._id],
        slots: [{
          componentType: 'lecture',
          groupNumber: 'L1',
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'room a',
          capacity: 40,
        }],
      });

      const response = await duplicate();

      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data.summary, { created: 1, skipped: 0, conflicted: 1 });
      assert.deepEqual(
        response.body.data.conflicts.map(({ type }) => type).sort(),
        ['instructor', 'room'],
      );
      assert.equal(
        (await CourseOffering.findOne({ course: course._id, term: targetTerm._id })).published,
        false,
      );
    });

    it('reports instructor conflicts between offerings copied in the same batch', async () => {
      await createSourceOffering();
      await createSourceOffering({
        course: skippedCourse._id,
        slots: [{
          componentType: 'lecture',
          groupNumber: 'L1',
          day: 'Monday',
          startTime: '09:30',
          endTime: '10:30',
          location: 'Different Room',
          capacity: 40,
        }],
      });

      const response = await duplicate();

      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data.summary, { created: 2, skipped: 0, conflicted: 1 });
      assert.equal(response.body.data.conflicts.length, 1);
      assert.equal(response.body.data.conflicts[0].type, 'instructor');
    });

    it('rejects source terms outside Winter, Spring, or Summer and sources not earlier than target', async () => {
      sourceTerm.season = 'Fall';
      await sourceTerm.save();
      const invalidSeason = await duplicate();
      assert.equal(invalidSeason.status, 400);
      assert.match(invalidSeason.body.message, /Winter, Spring, or Summer/);

      sourceTerm.season = 'Winter';
      await sourceTerm.save();
      const laterSource = await duplicate(sourceTerm._id, earlierTargetTerm._id);
      assert.equal(laterSource.status, 400);
      assert.match(laterSource.body.message, /earlier than the target/);
    });

    it('requires an administrator and valid existing terms', async () => {
      const forbidden = await duplicate(sourceTerm._id, targetTerm._id, 'coordinator');
      assert.equal(forbidden.status, 403);

      const invalidId = await request(app)
        .post('/api/offerings/duplicate')
        .set('x-role', 'administrator')
        .send({ sourceTermId: 'invalid', targetTermId: String(targetTerm._id) });
      assert.equal(invalidId.status, 400);

      const missingTerm = await duplicate(new mongoose.Types.ObjectId());
      assert.equal(missingTerm.status, 404);
    });
  },
);
