import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { ROLES } from '../src/constants/roles.js';
import jwt from 'jsonwebtoken';
import { connectDatabase } from '../src/config/database.js';

describe('Advisor Students Search and Filter API', () => {
  let advisorToken;

  after(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  const setup = async () => {
    if (mongoose.connection.readyState === 0) {
      await connectDatabase();
    }

    const testEmails = [
      'advisor@guc.edu.eg',
      'other-advisor@guc.edu.eg',
      'alice@student.guc.edu.eg',
      'bob@student.guc.edu.eg',
      'carol@student.guc.edu.eg',
      'normal@student.guc.edu.eg',
    ];
    const oldTestUsers = await User.find({ email: { $in: testEmails } }).select('_id');
    await StudentProfile.deleteMany({
      $or: [
        { user: { $in: oldTestUsers.map((user) => user._id) } },
        { studentId: { $in: ['64-12345', '64-54321', '64-99999', '64-88888'] } },
      ],
    });
    await User.deleteMany({ email: { $in: testEmails } });

    const advisor = await User.create({
      fullName: 'Test Advisor',
      email: 'advisor@guc.edu.eg',
      role: ROLES.ADVISOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });
    const otherAdvisor = await User.create({
      fullName: 'Other Advisor',
      email: 'other-advisor@guc.edu.eg',
      role: ROLES.ADVISOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });

    const student1 = await User.create({
      fullName: 'Alice Smith',
      email: 'alice@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });

    const student2 = await User.create({
      fullName: 'Bob Jones',
      email: 'bob@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });
    const student3 = await User.create({
      fullName: 'Carol Jones',
      email: 'carol@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });
    const normalStudent = await User.create({
      fullName: 'Normal Student',
      email: 'normal@student.guc.edu.eg',
      role: ROLES.NORMAL_STUDENT,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });

    await StudentProfile.create([
      {
        user: student1._id,
        studentId: '64-12345',
        studentType: 'Advising Student',
        advisor: advisor._id,
        major: 'CS',
        currentSemester: 3,
        workflowStatus: 'Draft',
        advisingReason: 'probation'
      },
      {
        user: student2._id,
        studentId: '64-54321',
        studentType: 'Advising Student',
        advisor: advisor._id,
        major: 'DMET',
        currentSemester: 4,
        scheduleStatus: 'Processed',
        workflowStatus: 'Processed',
        advisingReason: 'unattended courses'
      },
      {
        user: student3._id,
        studentId: '64-99999',
        studentType: 'Advising Student',
        advisor: otherAdvisor._id,
        major: 'CS',
        currentSemester: 2,
        workflowStatus: 'Draft',
        advisingReason: 'probation'
      },
      {
        user: normalStudent._id,
        studentId: '64-88888',
        studentType: 'Normal Student',
        advisor: advisor._id,
        major: 'CS',
        currentSemester: 1,
        workflowStatus: 'Schedule Assigned'
      }
    ]);

    advisorToken = jwt.sign({ id: advisor._id, role: ROLES.ADVISOR }, env.jwtSecret, { expiresIn: '1h' });
  };

  it('should search by partial student ID', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?q=123')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 1);
    assert.strictEqual(res.body.data.students[0].studentId, '64-12345');
  });

  it('should search by partial name (case-insensitive)', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?q=ALICE')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 1);
    assert.strictEqual(res.body.data.students[0].fullName, 'Alice Smith');
  });

  it('should search by partial email', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?q=bob')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 1);
    assert.strictEqual(res.body.data.students[0].fullName, 'Bob Jones');
  });

  it('should filter by major', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?major=CS')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 2);
    assert.ok(res.body.data.students.every((student) => student.major === 'CS'));
  });

  it('should filter by "me" advisor', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?advisorId=me')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 2);
  });

  it('lists advising students assigned to other advisors but excludes normal students', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 3);
    assert.ok(res.body.data.students.some((student) => student.studentId === '64-99999'));
    assert.ok(!res.body.data.students.some((student) => student.studentId === '64-88888'));
  });

  it('filters using the actual schedule status field', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?scheduleStatus=Processed')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(res.body.data.students.map((student) => student.studentId), ['64-54321']);
  });

  it('returns advising details for the selected student', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students/64-12345')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.fullName, 'Alice Smith');
    assert.strictEqual(res.body.data.studentId, '64-12345');
    assert.strictEqual(res.body.data.scheduleStatus, 'Draft');
    assert.strictEqual(res.body.data.advisor.fullName, 'Test Advisor');
    assert.deepStrictEqual(res.body.data.pendingRequestTypes, []);
  });

  it('should return 400 for invalid filter value', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?major=INVALID')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 400);
    assert.ok(res.body.message.includes('Invalid major'));
  });

  it('should combine search and filter', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?q=Alice&major=CS')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 1);
    assert.strictEqual(res.body.data.students[0].fullName, 'Alice Smith');
  });

  it('should handle no results', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?q=NonExistent')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 0);
  });
});
