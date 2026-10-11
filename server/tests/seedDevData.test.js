import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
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
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function runSeed() {
  return spawnSync(process.execPath, ['src/utils/seedDevData.js'], {
    cwd: serverDir,
    env: { ...process.env, MONGODB_DB_NAME: env.mongoDbName },
    encoding: 'utf8',
  });
}

async function dropTestDatabase() {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), `refusing to drop database "${env.mongoDbName}"`);
  await mongoose.connection.db.dropDatabase();
}

describe('Dev seed script', () => {
  before(async () => {
    if (mongoose.connection.readyState === 0) await connectDatabase();
    await dropTestDatabase();
    await Course.init();
    await mongoose.connection.db.collection('courses').insertOne({ code: 'PHYS 101', name: 'Physics (legacy record)' });
  });

  after(async () => {
    await dropTestDatabase();
    await mongoose.disconnect();
  });

  it('runs without errors even when an older course record already exists', async () => {
    const result = runSeed();
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.doesNotMatch(result.stdout + result.stderr, /Failed|Seeding failed/);
    assert.match(result.stdout, /= course PHYS 101/);

    const legacy = await mongoose.connection.db.collection('courses').findOne({ code: 'PHYS 101' });
    assert.equal(legacy.name, 'Physics (legacy record)');
  });

  it('creates the staff, students, courses, electives, term and published offerings', async () => {
    assert.equal(await User.countDocuments({ role: ROLES.ADMINISTRATOR }), 1);
    assert.equal(await User.countDocuments({ role: ROLES.COORDINATOR }), 1);
    assert.equal(await User.countDocuments({ role: ROLES.ADVISOR }), 5);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Advising Student' }), 14);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Normal Student' }), 316);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Normal Student', major: 'CS', currentSemester: 5 }), 158);
    assert.ok((await Course.countDocuments({ courseType: 'elective' })) >= 10);
    assert.ok(await AcademicTerm.exists({ academicYear: '2026/2027', season: 'Winter' }));
    assert.equal(await CourseOffering.countDocuments({ published: true }), 15);

    const probation = await StudentProfile.findOne({ studentId: '52-10001' });
    assert.equal(probation.academicStanding, 'Probation');
    assert.equal(probation.advisingReason, 'probation');
  });

  it('can be run again without creating duplicates', async () => {
    const before = await Promise.all([User.countDocuments(), StudentProfile.countDocuments(), Course.countDocuments(), CourseOffering.countDocuments()]);
    const result = runSeed();
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /Created 0:/);
    const afterCounts = await Promise.all([User.countDocuments(), StudentProfile.countDocuments(), Course.countDocuments(), CourseOffering.countDocuments()]);
    assert.deepEqual(afterCounts, before);
  });

  it('every cohort can build a clash-free template for each lecture group, and no more groups than lectures', async () => {
    const term = await AcademicTerm.findOne({ academicYear: '2026/2027', season: 'Winter' });
    const allOfferings = await CourseOffering.find({ term: term._id });
    const coordinator = (method, url) => request(app)[method](url).set('x-role', ROLES.COORDINATOR);
    const templateFor = (cohort, group, tutorial) => {
      const offerings = allOfferings.filter((offering) => offering.eligibleGroups.includes(cohort));
      const wanted = { lecture: `L${group}`, tutorial: `T${tutorial}`, lab: `Lab${tutorial}` };
      return offerings.map((offering) => ({
        offering: String(offering._id),
        slots: offering.slots.filter((slot) => slot.groupNumber === wanted[slot.componentType]).map((slot) => String(slot._id)),
      }));
    };
    const create = (major, semester, group, tutorial) =>
      coordinator('post', '/api/schedule-templates').send({
        term: String(term._id),
        major,
        semester,
        groupNumber: group,
        courses: templateFor(`${major} ${semester}`, group, tutorial),
      });

    const templateIds = [];
    for (let group = 1; group <= 3; group += 1) {
      const response = await create('CS', 5, group, group);
      assert.equal(response.status, 201, `CS 5 group ${group}: ${response.body.message}`);
      templateIds.push(response.body.data._id);
    }
    const fourth = await create('CS', 5, 4, 4);
    assert.equal(fourth.status, 400);

    for (const [major, semester] of [['CS', 3], ['DMET', 7]]) {
      for (let group = 1; group <= 2; group += 1) {
        const response = await create(major, semester, group, group + 2);
        assert.equal(response.status, 201, `${major} ${semester} group ${group}: ${response.body.message}`);
      }
    }

    const published = await coordinator('put', `/api/schedule-templates/${templateIds[0]}`).send({ published: true });
    assert.equal(published.status, 200, published.body.message);

    const students = await coordinator('get', `/api/schedule-templates/${templateIds[0]}/students`);
    assert.equal(students.status, 200);
    assert.equal(students.body.data.length, 158);

    const seif = students.body.data.find((student) => student.studentId === '58-20001');
    const assigned = await coordinator('post', `/api/schedule-templates/${templateIds[0]}/assign`).send({ studentProfileId: seif._id });
    assert.equal(assigned.status, 200, assigned.body.message);
    assert.equal(await Schedule.countDocuments({ status: 'processed' }), 1);
  });
});
