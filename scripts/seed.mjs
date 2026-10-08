import mongoose from 'mongoose';
import { ROLES } from '../server/src/constants/roles.js';
import { env } from '../server/src/config/env.js';
import User from '../server/src/models/User.js';
import StudentProfile from '../server/src/models/StudentProfile.js';

const WORKFLOW_STATUSES = [
  'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending',
  'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment',
  'Ready to Process', 'Processed', 'Reopened'
];

const ADVISING_REASONS = [
  'probation', 'more than two failed courses in a season', 'unattended courses',
  'undeclared CS or DMET major', 'transfer from another major/university'
];

async function seed() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(env.mongoUri);
    console.log('Connected to MongoDB');
    console.log('Seeding database...');

    await User.deleteMany({});
    await StudentProfile.deleteMany({});

    const advisors = [];
    for (let i = 1; i <= 5; i++) {
      advisors.push({
        fullName: `Advisor ${i}`,
        email: `advisor${i}@guc.edu.eg`,
        role: ROLES.ADVISOR,
        accountStatus: 'active',
        password: 'Password123!'
      });
    }
    const admin = { fullName: 'Administrator', email: 'admin@guc.edu.eg', role: ROLES.ADMINISTRATOR, accountStatus: 'active', password: 'Password123!' };
    const coordinator = { fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', role: ROLES.COORDINATOR, accountStatus: 'active', password: 'Password123!' };

    const createdUsers = await User.insertMany([...advisors, admin, coordinator]);
    const advisorUsers = createdUsers.filter(u => u.role === ROLES.ADVISOR);

    const students = [];
    for (let i = 1; i <= 10; i++) {
      const gpa = (Math.random() * (4.0 - 2.0) + 2.0).toFixed(2);
      const studentUser = {
        fullName: `Student ${i}`,
        email: `student${i}@student.guc.edu.eg`,
        role: ROLES.ADVISING_STUDENT,
        accountStatus: i === 10 ? 'inactive' : 'active',
        password: 'Password123!'
      };

      const createdStudentUser = await User.create(studentUser);

      students.push({
        user: createdStudentUser._id,
        studentId: `64-${10000 + i}`,
        major: i % 2 === 0 ? 'CS' : 'DMET',
        faculty: 'MET',
        currentSemester: 3,
        gpa: parseFloat(gpa),
        academicStanding: parseFloat(gpa) >= 3.70 ? 'Probation' : 'Good Academic Standing',
        advisor: advisorUsers[Math.floor(Math.random() * advisorUsers.length)]._id,
        workflowStatus: WORKFLOW_STATUSES[i % WORKFLOW_STATUSES.length],
        blockingStep: `Step for ${WORKFLOW_STATUSES[i % WORKFLOW_STATUSES.length]}`,
        workflowUpdatedAt: new Date(Date.now() - Math.floor(Math.random() * 1000000000)),
        advisingReason: ADVISING_REASONS[Math.floor(Math.random() * ADVISING_REASONS.length)]
      });
    }

    await StudentProfile.insertMany(students);
    console.log('Database seeded successfully!');
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    process.exit(0);
  }
}

seed();
