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

  beforeAll(async () => {
    await mongoose.connect(env.mongoUri);

    // Seed test users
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
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('should allow advisor to get all students', async () => {
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${advisorToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.students)).toBe(true);
  });

  it('should forbid non-advisors (e.g. students)', async () => {
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${studentToken}`]);

    expect(res.status).toBe(403);
  });

  it('should forbid admins from the advisor-specific endpoint', async () => {
    const res = await request(app)
      .get('/api/advisor/students')
      .set('Cookie', [`token=${adminToken}`]);

    expect(res.status).toBe(403);
  });

  it('should return 401 for unauthenticated requests', async () => {
    const res = await request(app)
      .get('/api/advisor/students');

    expect(res.status).toBe(401);
  });

  it('should return paginated results', async () => {
    const res = await request(app)
      .get('/api/advisor/students?page=1&limit=1')
      .set('Cookie', [`token=${advisorToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.page).toBe(1);
    expect(res.body.data.pagination.limit).toBe(1);
  });
});
