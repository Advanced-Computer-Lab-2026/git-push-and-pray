import 'dotenv/config';
import { describe, it } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { ROLES } from '../src/constants/roles.js';
import jwt from 'jsonwebtoken';

describe('Advisor Students Search and Filter API', () => {
  let advisorToken;

  const setup = async () => {
    const uri = env.mongoUri || process.env.MONGODB_URI;
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }

    await User.deleteMany({});
    await StudentProfile.deleteMany({});

    const advisor = await User.create({
      fullName: 'Test Advisor',
      email: 'advisor@guc.edu.eg',
      role: ROLES.ADVISOR,
      accountStatus: 'active'
    });

    const student1 = await User.create({
      fullName: 'Alice Smith',
      email: 'alice@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      accountStatus: 'active'
    });

    const student2 = await User.create({
      fullName: 'Bob Jones',
      email: 'bob@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      accountStatus: 'active'
    });

    await StudentProfile.create([
      {
        user: student1._id,
        studentId: '64-12345',
        advisor: advisor._id,
        major: 'CS',
        workflowStatus: 'Draft',
        advisingReason: 'probation'
      },
      {
        user: student2._id,
        studentId: '64-54321',
        advisor: advisor._id,
        major: 'DMET',
        workflowStatus: 'Processed',
        advisingReason: 'unattended courses'
      }
    ]);

    advisorToken = jwt.sign({ id: advisor._id, role: ROLES.ADVISOR }, env.JWT_SECRET, { expiresIn: '1h' });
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
    assert.strictEqual(res.body.data.students.length, 1);
    assert.strictEqual(res.body.data.students[0].major, 'CS');
  });

  it('should filter by "me" advisor', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?advisorId=me')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.students.length, 2);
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
