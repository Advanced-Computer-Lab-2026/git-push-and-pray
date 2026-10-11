import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import StudentProfile from '../src/models/StudentProfile.js';
import { updateStudentAccountStatus } from '../src/controllers/studentController.js';

test('account status mutation changes only the user account flag and preserves student history', async () => {
  const oldReadyState = mongoose.connection.readyState;
  const oldFindById = StudentProfile.findById;
  const academicHistory = [{ course: 'CSEN 401', grade: 'A' }];
  const scheduleHistory = [{ term: '2025/2026 Winter', status: 'Processed' }];
  let saveCount = 0;
  const user = {
    fullName: 'Mariam Hassan',
    email: 'mariam.hassan@student.guc.edu.eg',
    role: 'normal-student',
    accountStatus: 'active',
    async save() {
      saveCount += 1;
    },
  };
  const profile = {
    _id: '64f000000000000000000001',
    user,
    academicHistory,
    scheduleHistory,
    async deleteOne() {
      throw new Error('Student profile must not be deleted.');
    },
  };

  mongoose.connection.readyState = 1;
  StudentProfile.findById = () => ({
    populate: async ({ path }) => {
      assert.equal(path, 'user');
      return profile;
    },
  });

  try {
    for (const accountStatus of ['inactive', 'active']) {
      const response = {
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(body) {
          this.body = body;
          return this;
        },
      };

      await updateStudentAccountStatus(
        {
          params: { id: profile._id },
          body: { accountStatus },
        },
        response,
        (error) => {
          throw error;
        },
      );

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.data.accountStatus, accountStatus);
      assert.equal(user.accountStatus, accountStatus);
      assert.equal(profile.academicHistory, academicHistory);
      assert.equal(profile.scheduleHistory, scheduleHistory);
    }

    assert.equal(saveCount, 2);
  } finally {
    StudentProfile.findById = oldFindById;
    mongoose.connection.readyState = oldReadyState;
  }
});
