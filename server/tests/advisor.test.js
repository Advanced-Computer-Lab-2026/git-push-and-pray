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

describe('Advisor Students API', () => {
  let advisorToken;
  let studentToken;
  let adminToken;

  after(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  const setup = async () => {
    // Use the env object directly since dotenv/config is called at the top
    if (!env.mongoUri) {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }
    if (mongoose.connection.readyState === 0) {
      await connectDatabase();
    }

    const testEmails = ['advisor@guc.edu.eg', 'student@student.guc.edu.eg', 'admin@guc.edu.eg'];
    const oldTestUsers = await User.find({ email: { $in: testEmails } }).select('_id');
    await StudentProfile.deleteMany({
      $or: [{ user: { $in: oldTestUsers.map((user) => user._id) } }, { studentId: '64-11111' }],
    });
    await User.deleteMany({ email: { $in: testEmails } });

    const advisor = await User.create({
      fullName: 'Test Advisor',
      email: 'advisor@guc.edu.eg',
      role: ROLES.ADVISOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });
    const student = await User.create({
      fullName: 'Test Student',
      email: 'student@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });
    const admin = await User.create({
      fullName: 'Test Admin',
      email: 'admin@guc.edu.eg',
      role: ROLES.ADMINISTRATOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active'
    });

    await StudentProfile.create({
      user: student._id,
      studentId: '64-11111',
      studentType: 'Advising Student',
      advisor: advisor._id,
      major: 'CS',
      currentSemester: 1,
      workflowStatus: 'Draft'
    });

    advisorToken = jwt.sign({ id: advisor._id, role: ROLES.ADVISOR }, env.jwtSecret, { expiresIn: '1h' });
    studentToken = jwt.sign({ id: student._id, role: ROLES.ADVISING_STUDENT }, env.jwtSecret, { expiresIn: '1h' });
    adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMINISTRATOR }, env.jwtSecret, { expiresIn: '1h' });
  };

  it('should allow advisor to get all students', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.students));
  });

  it('should forbid non-advisors (e.g. students)', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${studentToken}`]);

    assert.strictEqual(res.status, 403);
  });

  it('should forbid admins from the advisor-specific endpoint', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${adminToken}`]);

    assert.strictEqual(res.status, 403);
  });

  it('should return 401 for unauthenticated requests', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students');

    assert.strictEqual(res.status, 401);
  });

  it('should return paginated results', async () => {
    await setup();
    const res = await request(app)
      .get('/api/advisor/students?page=1&limit=1')
      .set('Cookie', [`token=${advisorToken}`]);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.pagination.page, 1);
    assert.strictEqual(res.body.data.pagination.limit, 1);
  });
});
