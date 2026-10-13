// Sprint 1 seed: CLEARS THE WHOLE DATABASE, then fills it with the Sprint 1 test data built in
// ./seed/sprint1SeedPlan.mjs (see the comment at the top of that file for what is created).
//
//   npm run seed:fresh                  # asks you to type the database name before wiping it
//   npm run seed:fresh -- --yes         # no question (for scripts)
//   npm run seed:fresh -- --dry-run     # builds and checks the data only; never connects
//
// Order of work: the data is built and checked first (no connection). Only if every check
// passes does it connect, wipe every collection, recreate the indexes and insert the data. The
// workflow statuses and the student search collection are then recalculated by the app's own
// services (Req 6), exactly as the server does at start-up.
//
// The database is the one in server/.env (MONGODB_URI + MONGODB_DB_NAME, default "test").
import dns from 'node:dns';
import readline from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
// Every model is imported so the wipe can recreate all of their indexes.
import '../src/models/AcademicTerm.js';
import '../src/models/Course.js';
import '../src/models/CourseOffering.js';
import '../src/models/Enrollment.js';
import '../src/models/Mail.js';
import '../src/models/Notification.js';
import '../src/models/OtpToken.js';
import '../src/models/Schedule.js';
import '../src/models/ScheduleTemplate.js';
import '../src/models/StandardScheduleGroup.js';
import { syncAllStudentSearchProfiles } from '../src/models/StudentProfile.js';
import '../src/models/StudentSchedule.js';
import '../src/models/StudentSchedulingPreference.js';
import '../src/models/User.js';
import '../src/models/view_advisor_failed_unattended_courses_attendance_model.js';
import '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import '../src/models/view_advisor_schedule_model.js';
import '../src/models/Wallet.js';
import '../src/models/WalletTransaction.js';
import '../src/models/WorkflowAction.js';
import { refreshAllWorkflowStatuses } from '../src/services/workflowStatusService.js';
import { SEED_PASSWORD, buildSeedPlan, verifySeedPlan } from './seed/sprint1SeedPlan.mjs';

const dryRun = process.argv.includes('--dry-run');
const skipConfirmation = process.argv.includes('--yes');
const INSERT_BATCH = 1000;

// mongodb+srv://user:password@host/... -> mongodb+srv://host/...
const redactUri = (uri) => uri.replace(/\/\/[^@/]*@/, '//');

async function confirmWipe(databaseName, collections) {
  console.log(`\nDatabase "${databaseName}" on ${redactUri(env.mongoUri)}`);
  if (collections.length === 0) {
    console.log('It is empty.');
  } else {
    console.log('Every document in these collections will be DELETED:');
    for (const { name, count } of collections) console.log(`  ${name}: ${count}`);
  }
  if (skipConfirmation) return true;
  if (!process.stdin.isTTY) {
    console.error('\nNo terminal to confirm in. Re-run with --yes to wipe without a question.');
    return false;
  }
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question(`\nType the database name (${databaseName}) to wipe it and seed: `);
    return answer.trim() === databaseName;
  } finally {
    prompt.close();
  }
}

async function main() {
  const now = new Date();
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const plan = buildSeedPlan({ passwordHash, now });
  const { prepared, counts } = await verifySeedPlan(plan, { comparePassword: bcrypt.compare });
  console.log('Seed plan checked: every rule holds.');
  console.table(counts);

  if (dryRun) {
    console.log('Dry run: nothing was written and no database connection was made.');
    return;
  }

  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  // autoIndex/autoCreate off: collections and indexes are created after the wipe, not before it.
  await mongoose.connect(env.mongoUri, {
    dbName: env.mongoDbName,
    serverSelectionTimeoutMS: 15000,
    autoIndex: false,
    autoCreate: false,
  });
  const { db } = mongoose.connection;

  try {
    const existing = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map(({ name }) => name)
      .filter((name) => !name.startsWith('system.'))
      .sort();
    const collections = [];
    for (const name of existing) collections.push({ name, count: await db.collection(name).estimatedDocumentCount() });

    if (!(await confirmWipe(db.databaseName, collections))) {
      console.log('Cancelled: nothing was changed.');
      process.exitCode = 1;
      return;
    }

    console.log('\nWiping...');
    for (const name of existing) await db.dropCollection(name);
    for (const Model of Object.values(mongoose.models)) await Model.createIndexes();

    console.log('Inserting...');
    for (const { Model, docs } of prepared) {
      for (let start = 0; start < docs.length; start += INSERT_BATCH) {
        await Model.collection.insertMany(docs.slice(start, start + INSERT_BATCH), { ordered: true });
      }
    }

    // Req 6: statuses are recalculated from the seeded workflow actions by the app's own service.
    await refreshAllWorkflowStatuses();
    await syncAllStudentSearchProfiles();

    const { accounts } = plan;
    console.log(`\nDone. Database "${db.databaseName}" now holds only the Sprint 1 seed data.`);
    console.log(`Current term: ${plan.currentTerm.season} ${plan.currentTerm.academicYear} `
      + `(advising deadline ${plan.currentTerm.dates.advisingDeadline.toDateString()}, `
      + `swap deadline ${plan.currentTerm.dates.normalSwapDeadline.toDateString()}).`);
    console.log(`\nEvery account's password: ${SEED_PASSWORD}`);
    console.table([
      { role: 'Administrator', email: accounts.admin.email },
      { role: 'Coordinator', email: accounts.coordinator.email },
      { role: 'Advisor', email: accounts.advisor1.email },
      { role: 'Advising student', email: accounts.alice.email },
      { role: 'Normal student', email: accounts.normal.email },
    ]);
  } catch (error) {
    console.error('\nSeeding stopped part-way; run the command again to start from a clean database.');
    throw error;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
