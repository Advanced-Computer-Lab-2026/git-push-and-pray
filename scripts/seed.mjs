import mongoose from 'mongoose';
import { ROLES } from '../server/src/constants/roles.js';
import { env } from '../server/src/config/env.js';
import User from '../server/src/models/User.js';
import StudentProfile from '../server/src/models/StudentProfile.js';
import Course from '../server/src/models/Course.js';
import { toCodeKey } from '../server/src/services/courseImportService.js';

const SEEDED_COURSES = [
  { code: 'CSEN 102', name: 'Introduction to Computer Science', creditHours: 6, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter' },
  { code: 'MATH 103', name: 'Maths', creditHours: 8, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter' },
  { code: 'CHEMp 102', name: 'Chemistry', creditHours: 2, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter' },
  { code: 'PHYS 101', name: 'Physics', creditHours: 5, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter' },
  { code: 'CSEN 202', name: 'Introduction to Computer Programming', creditHours: 6, courseType: 'core', faculty: 'MET', recommendedSemester: 2, offeringSeason: 'Spring', prerequisites: ['CSEN 102'] },
  { code: 'MATH 203', name: 'Mathematics I', creditHours: 8, courseType: 'core', faculty: 'MET', recommendedSemester: 2, offeringSeason: 'Spring', prerequisites: ['MATH 103'] },
  { code: 'CSEN 301', name: 'Data Structures and Algorithms', creditHours: 6, courseType: 'core', faculty: 'CS', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: ['CSEN 202'] },
  { code: 'HUMA 101', name: 'Academic English', creditHours: 3, courseType: 'huma', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter' },
];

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

    for (const course of SEEDED_COURSES) {
      const codeKey = toCodeKey(course.code);
      await Course.findOneAndUpdate(
        { codeKey },
        {
          ...course,
          codeKey,
          offeringSeasons: [course.offeringSeason],
          prerequisites: course.prerequisites || [],
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }

    console.log('Database seeded successfully!');
    console.log('Admin: admin@guc.edu.eg / Password123!');
    console.log('Advisor: advisor1@guc.edu.eg / Password123!');
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    process.exit(0);
  }
}

seed();
