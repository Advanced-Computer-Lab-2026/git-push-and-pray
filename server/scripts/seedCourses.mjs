import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase as connectDB } from '../src/config/database.js';
import Course from '../src/models/Course.js';

// Get absolute path to project root
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootEnvPath = path.resolve(__dirname, '..', '..', '.env');

// Explicitly load .env from project root
dotenv.config({ path: rootEnvPath });

// Course data based on MET and DMET Curriculum
const courses = [
  {
    code: 'CSEN 101',
    name: 'Introduction to Computer Science',
    creditHours: 3,
    courseType: 'core',
    faculty: 'CS',
    recommendedSemester: 1,
    offeringSeason: 'Winter',
    prerequisites: []
  },
  {
    code: 'CSEN 102',
    name: 'Structured Programming',
    creditHours: 3,
    courseType: 'core',
    faculty: 'CS',
    recommendedSemester: 1,
    offeringSeason: 'Winter',
    prerequisites: ['CSEN 101']
  },
  {
    code: 'MATH 101',
    name: 'Calculus I',
    creditHours: 3,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeason: 'Winter',
    prerequisites: []
  },
  {
    code: 'MATH 102',
    name: 'Calculus II',
    creditHours: 3,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 2,
    offeringSeason: 'Spring',
    prerequisites: ['MATH 101']
  },
  {
    code: 'PHYS 101',
    name: 'General Physics I',
    creditHours: 3,
    courseType: 'core',
    faculty: 'MET',
    recommendedSemester: 1,
    offeringSeason: 'Winter',
    prerequisites: []
  },
  {
    code: 'CSEN 201',
    name: 'Object Oriented Programming',
    creditHours: 3,
    courseType: 'core',
    faculty: 'CS',
    recommendedSemester: 2,
    offeringSeason: 'Spring',
    prerequisites: ['CSEN 102']
  },
  {
    code: 'CSEN 202',
    name: 'Data Structures',
    creditHours: 3,
    courseType: 'core',
    faculty: 'CS',
    recommendedSemester: 3,
    offeringSeason: 'Winter',
    prerequisites: ['CSEN 201']
  },
  {
    code: 'CSEN 301',
    name: 'Operating Systems',
    creditHours: 3,
    courseType: 'core',
    faculty: 'CS',
    recommendedSemester: 4,
    offeringSeason: 'Spring',
    prerequisites: ['CSEN 202']
  }
];

async function seed() {
  try {
    await connectDB();
    console.log('Connected to database.');

    // Pass 1: Create/Update courses without prerequisites
    console.log('Seeding courses...');
    for (const course of courses) {
      await Course.findOneAndUpdate(
        { code: course.code.toUpperCase() },
        {
          name: course.name,
          creditHours: course.creditHours,
          courseType: course.courseType,
          faculty: course.faculty,
          recommendedSemester: course.recommendedSemester,
          offeringSeasons: [course.offeringSeason]
        },
        { upsert: true, new: true }
      );
    }

    // Pass 2: Link prerequisites
    console.log('Linking prerequisites...');
    for (const course of courses) {
      if (course.prerequisites && course.prerequisites.length > 0) {
        const prereqIds = await Promise.all(
          course.prerequisites.map(async (code) => {
            const found = await Course.findOne({ code: code.toUpperCase() });
            return found ? found._id : null;
          })
        );

        await Course.findOneAndUpdate(
          { code: course.code.toUpperCase() },
          { prerequisites: prereqIds.filter(id => id !== null) }
        );
      }
    }

    console.log('Course seeding completed successfully.');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding courses:', error);
    process.exit(1);
  }
}

seed();
