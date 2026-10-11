// Brings the course catalogue in line with the MET/DMET curriculum sheet
// (server/src/utils/curriculumData.json). NEVER deletes anything:
//  - sheet courses that are missing are created,
//  - sheet courses that exist get the sheet's code, name, hours, type, faculty, major,
//    recommended semester, prerequisites and extra cohorts (offering seasons are kept),
//  - courses that are not in the sheet (electives, other data) are left untouched.
//
//   node server/scripts/syncCurriculumFromSheet.mjs           # dry run: prints the differences
//   node server/scripts/syncCurriculumFromSheet.mjs --apply   # writes them
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import Course from '../src/models/Course.js';

const apply = process.argv.includes('--apply');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sheet = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/utils/curriculumData.json'), 'utf8'));
const codeKey = (code) => String(code).trim().replace(/\s+/g, ' ').toLowerCase();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const courses = await Course.find({}).lean();
  const byKey = new Map(courses.map((course) => [course.codeKey || codeKey(course.code), course]));
  const codeById = new Map(courses.map((course) => [String(course._id), course.code]));
  const prerequisiteCodes = (values = []) =>
    values.map((value) => codeById.get(String(value)) || String(value)).map((code) => code.trim().replace(/\s+/g, ' '));

  let created = 0;
  let updated = 0;
  console.log(`${apply ? 'Applying' : 'Dry run'} on database "${env.mongoDbName}" (${sheet.length} sheet courses)\n`);

  for (const entry of sheet) {
    const wanted = {
      code: entry.code,
      name: entry.name,
      creditHours: entry.creditHours,
      lectureHours: entry.lectureHours,
      tutorialHours: entry.tutorialHours,
      labHours: entry.labHours,
      courseType: entry.courseType,
      faculty: entry.faculty,
      major: entry.major,
      recommendedSemester: entry.recommendedSemester,
      prerequisites: entry.rawPrereqs,
      additionalCohorts: entry.additionalCohorts ?? [],
    };
    const current = byKey.get(codeKey(entry.code));

    if (!current) {
      created += 1;
      console.log(`+ create ${entry.code} — ${entry.name}`);
      if (apply) {
        await Course.create({
          ...wanted,
          codeKey: codeKey(entry.code),
          offeringSeasons: entry.offeringSeasons,
          offeringSeason: entry.offeringSeasons[0],
          description: `${entry.faculty} ${entry.courseType.toUpperCase()} course for Semester ${entry.recommendedSemester}.`,
        });
      }
      continue;
    }

    const currentValues = {
      ...current,
      prerequisites: prerequisiteCodes(current.prerequisites),
      additionalCohorts: (current.additionalCohorts || []).map(({ major, semester }) => ({ major, semester })),
    };
    const changes = Object.fromEntries(
      Object.entries(wanted).filter(([field, value]) => !same(currentValues[field], value)),
    );
    if (Object.keys(changes).length === 0) continue;

    updated += 1;
    console.log(`~ update ${entry.code}: ${Object.entries(changes)
      .map(([field, value]) => `${field} ${JSON.stringify(currentValues[field] ?? null)} -> ${JSON.stringify(value)}`)
      .join('; ')}`);
    if (apply) await Course.updateOne({ _id: current._id }, { $set: changes }, { runValidators: true });
  }

  const sheetKeys = new Set(sheet.map((entry) => codeKey(entry.code)));
  const extra = courses.filter((course) => !sheetKeys.has(course.codeKey || codeKey(course.code)));
  console.log(`\n${created} to create, ${updated} to update${apply ? ' (applied)' : ' (dry run, nothing written)'}.`);
  console.log(`${extra.length} catalogue course(s) are not in the sheet and were left untouched: ${extra.map((course) => course.code).join(', ')}`);
} finally {
  await mongoose.disconnect();
}
