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
import { lectureGroupForTutorial, slotsOverlap } from '../src/services/scheduleTemplateService.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const number = (groupNumber) => Number(String(groupNumber).match(/\d+/)[0]);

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

function buildTemplateCourses(offerings, group) {
  const withTutorials = offerings.filter((offering) => offering.slots.some((slot) => slot.componentType === 'tutorial'));
  const tutorials = [...new Set(withTutorials.flatMap((offering) => offering.slots
    .filter((slot) => slot.componentType === 'tutorial')
    .map((slot) => number(slot.groupNumber))))].sort((a, b) => a - b);
  const tutorial = tutorials.find((candidate) => withTutorials.every((offering) => [null, group].includes(lectureGroupForTutorial(offering, candidate))));

  const chosen = [];
  return offerings.map((offering) => {
    const fixed = offering.slots.filter((slot) =>
      (slot.componentType === 'lecture' && number(slot.groupNumber) === group) ||
      (slot.componentType === 'tutorial' && number(slot.groupNumber) === tutorial));
    chosen.push(...fixed);
    return { offering, fixed };
  }).map(({ offering, fixed }) => {
    const labGroups = [...new Set(offering.slots.filter((slot) => slot.componentType === 'lab').map((slot) => slot.groupNumber))];
    const labGroup = labGroups.find((candidate) => {
      const labSlots = offering.slots.filter((slot) => slot.groupNumber === candidate);
      return labSlots.every((labSlot) => !chosen.some((other) => slotsOverlap(labSlot, other)));
    });
    const labSlots = labGroup ? offering.slots.filter((slot) => slot.groupNumber === labGroup) : [];
    chosen.push(...labSlots);
    return { offering: String(offering._id), slots: [...fixed, ...labSlots].map((slot) => String(slot._id)) };
  });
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

  it('creates the staff, students of every semester, term and 30 tutorials split over the lecture groups', async () => {
    assert.equal(await User.countDocuments({ role: ROLES.ADMINISTRATOR }), 1);
    assert.equal(await User.countDocuments({ role: ROLES.COORDINATOR }), 1);
    assert.equal(await User.countDocuments({ role: ROLES.ADVISOR }), 6);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Advising Student' }), 15);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Normal Student' }), 736);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Normal Student', major: 'CS', currentSemester: 1 }), 90);
    assert.equal(await StudentProfile.countDocuments({ studentType: 'Normal Student', major: 'CS', currentSemester: 5 }), 158);
    assert.ok((await Course.countDocuments({ courseType: 'elective' })) >= 10);
    assert.ok(await AcademicTerm.exists({ academicYear: '2026/2027', season: 'Spring' }));
    // 40 cohort offerings + 4 CS semester-10 offerings (HUMA 1001, CSEN 1001-1003)
    assert.equal(await CourseOffering.countDocuments({ published: true }), 44);

    const math501 = (await CourseOffering.find().populate('course', 'code')).find((offering) => offering.course.code === 'MATH 501');
    const tutorials = new Set(math501.slots.filter((slot) => slot.componentType === 'tutorial').map((slot) => slot.groupNumber));
    assert.equal(tutorials.size, 30);
    assert.equal(lectureGroupForTutorial(math501, 1), 1);
    assert.equal(lectureGroupForTutorial(math501, 10), 1);
    assert.equal(lectureGroupForTutorial(math501, 11), 2);
    assert.equal(lectureGroupForTutorial(math501, 30), 3);

    const probation = await StudentProfile.findOne({ studentId: '52-10001' });
    assert.equal(probation.academicStanding, 'Probation');
    assert.equal(probation.advisingReason, 'probation');

    const adham = await User.findOne({ email: 'adham.abdelkareem@student.guc.edu.eg' }).select('+passwordHash');
    assert.equal(adham.fullName, 'Adham Abdelkareem');
    assert.equal(adham.role, ROLES.ADVISING_STUDENT);
    assert.equal(adham.accountStatus, 'active');
    assert.equal(await adham.comparePassword('password123'), true);
    const adhamProfile = await StudentProfile.findOne({ user: adham._id });
    assert.equal(adhamProfile.studentType, 'Advising Student');
    assert.equal(adhamProfile.advisor, null);

    const hadwa = await User.findOne({ email: 'hadwa.hassan@guc.edu.eg' }).select('+passwordHash');
    assert.equal(hadwa.fullName, 'Hadwa Hassan');
    assert.equal(hadwa.role, ROLES.ADVISOR);
    assert.equal(hadwa.accountStatus, 'active');
    assert.equal(hadwa.advisingStatus, 'pending');
    assert.equal(await hadwa.comparePassword('password123'), true);
  });

  it('can be run again without creating duplicates', async () => {
    const before = await Promise.all([User.countDocuments(), StudentProfile.countDocuments(), Course.countDocuments(), CourseOffering.countDocuments()]);
    const result = runSeed();
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /Created 0:/);
    const afterCounts = await Promise.all([User.countDocuments(), StudentProfile.countDocuments(), Course.countDocuments(), CourseOffering.countDocuments()]);
    assert.deepEqual(afterCounts, before);
  });

  it('every cohort can build a template for each of its lecture groups, and no more groups than lectures', async () => {
    const term = await AcademicTerm.findOne({ academicYear: '2026/2027', season: 'Spring' });
    const coordinator = (method, url) => request(app)[method](url).set('x-role', ROLES.COORDINATOR);
    const cohorts = [['CS', 1, 3], ['CS', 2, 2], ['CS', 3, 2], ['CS', 4, 3], ['CS', 5, 3], ['CS', 6, 2], ['CS', 7, 2], ['DMET', 7, 2]];
    const created = {};

    for (const [major, semester, lectureGroups] of cohorts) {
      const options = await coordinator('get', `/api/schedule-templates/options?term=${term._id}&major=${major}&semester=${semester}`);
      assert.equal(options.status, 200);
      const offerings = await CourseOffering.find({ _id: { $in: options.body.data.offerings.map((offering) => offering._id) } });
      assert.ok(offerings.length >= 4, `${major} ${semester} has only ${offerings.length} courses`);

      for (let group = 1; group <= lectureGroups + 1; group += 1) {
        const response = await coordinator('post', '/api/schedule-templates').send({
          term: String(term._id),
          major,
          semester,
          groupNumber: group,
          courses: buildTemplateCourses(offerings, group),
        });
        if (group <= lectureGroups) {
          assert.equal(response.status, 201, `${major} ${semester} group ${group}: ${response.body.message}`);
          created[`${major} ${semester} ${group}`] = response.body.data._id;
        } else {
          assert.equal(response.status, 400, `${major} ${semester} group ${group} should not exist`);
        }
      }
    }

    const semesterOne = await coordinator('get', `/api/schedule-templates/options?term=${term._id}&major=CS&semester=1`);
    assert.ok(!semesterOne.body.data.offerings.some((offering) => offering.course.code === 'MATH 501'));

    const templateId = created['CS 1 1'];
    const published = await coordinator('put', `/api/schedule-templates/${templateId}`).send({ published: true });
    assert.equal(published.status, 200, published.body.message);
    const students = await coordinator('get', `/api/schedule-templates/${templateId}/students`);
    assert.equal(students.status, 200);
    assert.equal(students.body.data.length, 90);

    const first = students.body.data.find((student) => student.accountStatus === 'active');
    const assigned = await coordinator('post', `/api/schedule-templates/${templateId}/assign`).send({ studentProfileId: first._id });
    assert.equal(assigned.status, 200, assigned.body.message);
    assert.equal(await Schedule.countDocuments({ status: 'processed' }), 1);
  });
});
