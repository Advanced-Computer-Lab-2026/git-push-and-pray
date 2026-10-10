import AcademicTerm from '../server/src/models/AcademicTerm.js';
import Course from '../server/src/models/Course.js';
import { connectDatabase } from '../server/src/config/database.js';
import mongoose from '../server/node_modules/mongoose/index.js';

const sampleCourses = [
  {
    code: 'CSEN 102',
    name: 'Introduction to Computer Science',
    creditHours: 6,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  },
  {
    code: 'MATH 103',
    name: 'Maths',
    creditHours: 8,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  },
  {
    code: 'CHEMt 102',
    name: 'Chemistry (Theory)',
    creditHours: 4,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  },
  {
    code: 'CHEMp 102',
    name: 'Chemistry (Practical)',
    creditHours: 2,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  },
  {
    code: 'PHYS 101',
    name: 'Physics',
    creditHours: 5,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
  },
  {
    code: 'CSEN 202',
    name: 'Introduction to Computer Programming',
    creditHours: 6,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 2,
    offeringSeasons: ['Spring', 'Winter'],
  },
  {
    code: 'MATH 203',
    name: 'Mathematics I',
    creditHours: 8,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 2,
    offeringSeasons: ['Spring', 'Winter'],
  },
  {
    code: 'DMET 502',
    name: 'Computer Graphics',
    creditHours: 6,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 5,
    offeringSeasons: ['Winter'],
  },
];

async function seed() {
  try {
    await connectDatabase();

    // 1. Seed Academic Term
    let term = await AcademicTerm.findOne({ academicYear: '2026/2027', season: 'Winter' });
    if (!term) {
      term = await AcademicTerm.create({
        academicYear: '2026/2027',
        season: 'Winter',
        dates: {
          termStart: new Date('2026-10-01'),
          termEnd: new Date('2027-02-15'),
          teachingStart: new Date('2026-10-08'),
          teachingEnd: new Date('2027-01-20'),
          advisingDeadline: new Date('2026-10-25'),
          normalSwapDeadline: new Date('2026-10-28'),
        },
      });
      console.log('Created Academic Term: Winter 2026/2027 (ID:', term._id.toString(), ')');
    } else {
      console.log('Academic Term already exists: Winter 2026/2027');
    }

    // 2. Seed Courses
    for (const courseData of sampleCourses) {
      const exists = await Course.findOne({ code: courseData.code });
      if (!exists) {
        await Course.create(courseData);
        console.log(`Created Course: ${courseData.code} - ${courseData.name}`);
      } else {
        console.log(`Course already exists: ${courseData.code}`);
      }
    }

    console.log('Database seeded successfully with MET & DMET curriculum sample data.');
  } catch (err) {
    console.error('Seed error:', err);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
    process.exit(0);
  }
}

seed();
