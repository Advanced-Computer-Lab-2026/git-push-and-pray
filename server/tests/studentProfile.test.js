import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { getStudentById } from '../src/controllers/studentController.js';

test('getStudentById populates advisor name and email alongside student data', async () => {
  const oldReadyState = mongoose.connection.readyState;
  const oldFindOne = StudentProfile.findOne;
  const oldFindById = StudentProfile.findById;

  const mockUser = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Advising Student User',
    email: 'advising.student@student.guc.edu.eg',
    role: 'advising-student',
    accountStatus: 'active',
  };

  const mockAdvisor = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Dr. Jane Advisor',
    email: 'jane.advisor@guc.edu.eg',
    role: 'advisor',
  };

  const mockProfile = {
    _id: new mongoose.Types.ObjectId(),
    studentId: '55-98765',
    studentType: 'Advising Student',
    major: 'Computer Science',
    currentSemester: 4,
    academicStanding: 'Good Standing',
    user: mockUser,
    advisor: mockAdvisor,
  };

  mongoose.connection.readyState = 1;
  StudentProfile.findOne = async () => mockProfile;
  StudentProfile.findById = () => ({
    populate: () => ({
      populate: async () => mockProfile,
    }),
  });

  try {
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await getStudentById({ params: { id: String(mockProfile._id) } }, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.studentId, '55-98765');
    assert.equal(res.body.data.advisor.name, 'Dr. Jane Advisor');
    assert.equal(res.body.data.advisor.fullName, 'Dr. Jane Advisor');
    assert.equal(res.body.data.advisor.email, 'jane.advisor@guc.edu.eg');
    assert.equal(res.body.data.assignedAdvisor.name, 'Dr. Jane Advisor');
    assert.equal(res.body.data.assignedAdvisor.email, 'jane.advisor@guc.edu.eg');
  } finally {
    StudentProfile.findOne = oldFindOne;
    StudentProfile.findById = oldFindById;
    mongoose.connection.readyState = oldReadyState;
  }
});

test('getStudentById returns null advisor when student has no advisor assigned', async () => {
  const oldReadyState = mongoose.connection.readyState;
  const oldFindOne = StudentProfile.findOne;
  const oldFindById = StudentProfile.findById;

  const mockProfile = {
    _id: new mongoose.Types.ObjectId(),
    studentId: '55-11111',
    studentType: 'Advising Student',
    user: {
      fullName: 'Unassigned Student',
      email: 'unassigned@student.guc.edu.eg',
      role: 'advising-student',
    },
    advisor: null,
  };

  mongoose.connection.readyState = 1;
  StudentProfile.findOne = async () => mockProfile;
  StudentProfile.findById = () => ({
    populate: () => ({
      populate: async () => mockProfile,
    }),
  });

  try {
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await getStudentById({ params: { id: String(mockProfile._id) } }, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.advisor, null);
    assert.equal(res.body.data.assignedAdvisor, null);
  } finally {
    StudentProfile.findOne = oldFindOne;
    StudentProfile.findById = oldFindById;
    mongoose.connection.readyState = oldReadyState;
  }
});

test('student profile endpoint reports database error when disconnected', async () => {
  const res = await request(app).get('/api/students/profile').set('x-role', 'advising-student');
  assert.equal(res.status, 503);
  assert.equal(res.body.success, false);
});
