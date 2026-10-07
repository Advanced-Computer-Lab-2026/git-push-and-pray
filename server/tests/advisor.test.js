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

describe('Advisor Students API', () => {
  let advisorToken;
  let studentToken;
  let adminToken;

  const setup = async () => {
    // Use the env object directly since dotenv/config is called at the top
    const uri = env.mongoUri || process.env.MONGODB_URI;
    if (!uri) {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }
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
    const student = await User.create({
      fullName: 'Test Student',
      email: 'student@student.guc.edu.eg',
      role: ROLES.ADVISING_STUDENT,
      accountStatus: 'active'
    });
    const admin = await User.create({
      fullName: 'Test Admin',
      email: 'admin@guc.edu.eg',
      role: ROLES.ADMINISTRATOR,
      accountStatus: 'active'
    });

    await StudentProfile.create({
      user: student._id,
      studentId: '64-11111',
      advisor: advisor._id,
      workflowStatus: 'Draft'
    });

    advisorToken = jwt.sign({ id: advisor._id, role: ROLES.ADVISOR }, env.JWT_SECRET, { expiresIn: '1h' });
    studentToken = jwt.sign({ id: student._id, role: ROLES.ADVISING_STUDENT }, env.JWT_SECRET, { expiresIn: '1h' });
    adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMINISTRATOR }, env.JWT_SECRET, { expiresIn: '1h' });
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
