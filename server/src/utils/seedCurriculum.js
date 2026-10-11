import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { connectDatabase } from '../config/database.js';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function seedCurriculum() {
  try {
    await connectDatabase();

    const dataPath = path.join(__dirname, 'curriculumData.json');
    if (!fs.existsSync(dataPath)) {
      console.error('curriculumData.json not found.');
      return;
    }

    const rawCourses = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    console.info(`Found ${rawCourses.length} courses to seed...`);

    // 1. Upsert all base courses first (without prerequisites)
    const codeToIdMap = new Map();

    for (const c of rawCourses) {
      const existing = await Course.findOneAndUpdate(
        { codeKey: String(c.code).trim().replace(/\s+/g, ' ').toLowerCase() },
        {
          code: c.code,
          codeKey: String(c.code).trim().replace(/\s+/g, ' ').toLowerCase(),
          name: c.name,
          creditHours: c.creditHours || 4,
          lectureHours: c.lectureHours || 2,
          tutorialHours: c.tutorialHours || 2,
          labHours: c.labHours || 0,
          courseType: c.courseType || 'core',
          faculty: c.faculty || 'MET',
          major: c.major || 'All',
          recommendedSemester: c.recommendedSemester || 1,
          offeringSeasons: c.offeringSeasons || ['Winter', 'Spring'],
          ...(c.additionalCohorts ? { additionalCohorts: c.additionalCohorts } : {}),
          description: `${c.faculty} ${c.courseType.toUpperCase()} course for Semester ${c.recommendedSemester}.`,
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      codeToIdMap.set(c.code.toUpperCase(), existing._id);
    }

    // 2. Link prerequisites
    for (const c of rawCourses) {
      if (c.rawPrereqs && c.rawPrereqs.length > 0) {
        const prereqIds = [];
        for (const rawP of c.rawPrereqs) {
          const cleanP = rawP.trim().toUpperCase();
          const targetId = codeToIdMap.get(cleanP);
          if (targetId) {
            prereqIds.push(targetId);
          }
        }
        if (prereqIds.length > 0) {
          await Course.updateOne(
            { code: c.code },
            { $set: { prerequisites: c.rawPrereqs.map((p) => String(p).trim().replace(/\s+/g, ' ')).filter(Boolean) } }
          );
        }
      }
    }

    // 3. Seed an initial Academic Term if none exist
    const termsCount = await AcademicTerm.countDocuments();
    if (termsCount === 0) {
      await AcademicTerm.create({
        academicYear: '2025/2026',
        season: 'Spring',
        dates: {
          termStart: new Date('2026-02-01T00:00:00.000Z'),
          teachingStart: new Date('2026-02-15T00:00:00.000Z'),
          teachingEnd: new Date('2026-05-30T00:00:00.000Z'),
          advisingDeadline: new Date('2026-03-01T23:59:59.000Z'),
          normalSwapDeadline: new Date('2026-02-28T23:59:59.000Z'),
          termEnd: new Date('2026-06-30T23:59:59.000Z'),
        },
        status: 'Active',
      });
      console.info('Initial academic term seeded.');
    }

    console.info('Curriculum and terms successfully seeded into database.');
    await mongoose.connection.close();
  } catch (err) {
    console.error('Error seeding curriculum:', err);
    process.exit(1);
  }
}

seedCurriculum().then(() => {
  console.info('Seeding finished.');
  process.exit(0);
});
