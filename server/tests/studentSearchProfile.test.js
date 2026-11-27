import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Schedule from '../src/models/Schedule.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import StudentProfile, {
  StudentSearchProfile,
  syncStudentSearchProfiles,
} from '../src/models/StudentProfile.js';
import { listStudents } from '../src/controllers/studentController.js';

test('student directory search filters and reads the search profile collection', async () => {
  const oldReadyState = mongoose.connection.readyState;
  const oldUserFind = User.find;
  const oldProfileFind = StudentSearchProfile.find;
  const oldScheduleFind = Schedule.find;
  const oldStudentScheduleFind = StudentSchedule.find;
  // listStudents also reads the students' schedules for "last updated".
  const scheduleProjections = [];
  const noSchedules = () => ({
    select(fields) {
      scheduleProjections.push(fields);
      return this;
    },
    lean: async () => [],
  });
  const oldDistinct = StudentProfile.distinct;
  let workflowRefreshQuery;
  StudentProfile.distinct = async (_field, query) => {
    workflowRefreshQuery = query;
    return [];
  };
  Schedule.find = noSchedules;
  StudentSchedule.find = noSchedules;
  const studentUser = {
    _id: '64f000000000000000000002',
    fullName: 'Mariam Hassan',
    email: 'mariam.hassan@student.guc.edu.eg',
    role: 'normal-student',
    accountStatus: 'active',
  };
  const searchProfile = {
    _id: '64f000000000000000000003',
    user: studentUser,
    studentId: 'ST123',
    major: 'Computer Science',
    currentSemester: 4,
  };
  let profileQuery;

  mongoose.connection.readyState = 1;
  User.find = () => ({
    select() {
      return { lean: async () => [{ _id: studentUser._id }] };
    },
  });
  StudentSearchProfile.find = (query) => {
    profileQuery = query;
    return {
      populate() {
        return this;
      },
      sort() {
        return this;
      },
      lean: async () => [searchProfile],
    };
  };

  try {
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

    await listStudents(
      { query: { search: 'ST123', major: 'Computer Science' } },
      response,
      (error) => {
        throw error;
      },
    );

    assert.equal(response.statusCode, 200);
    assert.equal(profileQuery.major instanceof RegExp, true);
    assert.equal(profileQuery.$and[0].$or[0].studentId instanceof RegExp, true);
    assert.equal(workflowRefreshQuery.workflowStatus, 'Swap Request Open');
    assert.deepEqual(scheduleProjections, ['student updatedAt', 'studentProfile updatedAt']);
    assert.equal(response.body.data[0].studentId, 'ST123');
  } finally {
    User.find = oldUserFind;
    StudentSearchProfile.find = oldProfileFind;
    StudentProfile.distinct = oldDistinct;
    Schedule.find = oldScheduleFind;
    StudentSchedule.find = oldStudentScheduleFind;
    mongoose.connection.readyState = oldReadyState;
  }
});

test('search profile synchronization mirrors operational profile fields', async () => {
  const oldBulkWrite = StudentSearchProfile.bulkWrite;
  let operations;
  StudentSearchProfile.bulkWrite = async (value) => {
    operations = value;
  };

  try {
    await syncStudentSearchProfiles([
      {
        _id: new mongoose.Types.ObjectId(),
        user: new mongoose.Types.ObjectId(),
        studentId: 'ST123',
        major: 'Computer Science',
        advisor: null,
        gpa: 3.8,
      },
    ]);

    assert.equal(operations.length, 1);
    assert.equal(operations[0].updateOne.update.$set.studentId, 'ST123');
    assert.equal(operations[0].updateOne.update.$set.major, 'Computer Science');
    assert.equal(operations[0].updateOne.update.$set.advisor, null);
    assert.equal('gpa' in operations[0].updateOne.update.$set, false);
    assert.equal(operations[0].updateOne.upsert, true);
  } finally {
    StudentSearchProfile.bulkWrite = oldBulkWrite;
  }
});

test('operational profile remains the model used for non-directory tasks', () => {
  assert.equal(StudentProfile.modelName, 'StudentProfile');
  assert.equal(StudentSearchProfile.modelName, 'StudentSearchProfile');
  assert.notEqual(StudentProfile.collection.name, StudentSearchProfile.collection.name);
});
