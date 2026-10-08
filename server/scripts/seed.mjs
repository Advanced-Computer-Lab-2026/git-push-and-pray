import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import StudentProfile from '../src/models/StudentProfile.js';

async function seed() {
  try {
    const uri = env.mongoUri || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not defined');
    await mongoose.connect(uri);

    console.log('Cleaning database...');
    await User.deleteMany({});
    await StudentProfile.deleteMany({});

    console.log('Seeding roles and users...');
    const admin = await User.create({ fullName: 'System Admin', email: 'admin@guc.edu.eg', role: 'administrator', accountStatus: 'active', password: 'password123' });
    const coordinator = await User.create({ fullName: 'Dept Coordinator', email: 'coord@guc.edu.eg', role: 'coordinator', accountStatus: 'active', password: 'password123' });
    
    const advisors = [];
    for (let i = 1; i <= 5; i++) {
      advisors.push(await User.create({
        fullName: `Advisor ${i}`,
        email: `advisor${i}@guc.edu.eg`,
        role: 'advisor',
        accountStatus: 'active',
        password: 'password123'
      }));
    }

    const majors = ['CS', 'DMET'];
    const reasons = [
      'probation',
      'more than two failed courses in a season',
      'unattended courses',
      'undeclared CS or DMET major',
      'transfer from another major/university'
    ];
    const statuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Processed', 'Reopened'];
    const requestTypes = ['Slot Change', 'Mandatory Course Removal', 'Extra Hours', 'Exit Exam', 'Graduation Plan'];

    console.log('Seeding students...');
    const students = [];
    
    // 1. Ensure every filter value has at least one student
    for (const major of majors) {
      for (const reason of reasons) {
        for (const status of statuses) {
          for (const type of requestTypes) {
            const user = await User.create({
              fullName: `Student ${major}-${reason.substring(0,3)}-${status.substring(0,3)}`,
              email: `student_${Math.random().toString(36).slice(2)}@student.guc.edu.eg`,
              role: 'advising-student',
              accountStatus: 'active',
              password: 'password123'
            });
            
            students.push({
              user: user._id,
              studentId: `64-${Math.floor(10000 + Math.random() * 90000)}`,
              major,
              advisingReason: reason,
              workflowStatus: status,
              pendingRequestTypes: [type],
              advisor: advisors[Math.floor(Math.random() * advisors.length)]._id,
              faculty: 'MET',
              currentSemester: Math.floor(Math.random() * 8) + 1,
              gpa: (Math.random() * 2 + 2).toFixed(2),
              academicStanding: Math.random() > 0.8 ? 'Probation' : 'Good Academic Standing'
            });
          }
        }
      }
    }

    // 2. Add some specific students for search testing
    const searchUsers = [
      { name: 'Alice Smith', email: 'alice@student.guc.edu.eg' },
      { name: 'Bob Jones', email: 'bob@student.guc.edu.eg' },
      { name: 'Charlie Brown', email: 'charlie@student.guc.edu.eg' }
    ];

    for (const s of searchUsers) {
      const user = await User.create({
        fullName: s.name,
        email: s.email,
        role: 'advising-student',
        accountStatus: 'active',
        password: 'password123'
      });
      students.push({
        user: user._id,
        studentId: `64-${Math.floor(10000 + Math.random() * 90000)}`,
        major: 'CS',
        advisor: advisors[0]._id,
        workflowStatus: 'Draft'
      });
    }

    await StudentProfile.insertMany(students);
    console.log(`Successfully seeded ${students.length} students and ${advisors.length} advisors.`);
    process.exit(0);
  } catch (err) {
    console.error('Seed error:', err);
    process.exit(1);
  }
}

seed();
