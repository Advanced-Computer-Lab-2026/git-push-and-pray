// Req 14 cleanup (PROPOSAL — review before running). Normal students must not have an advisor.
// Lists every normal student that still has one (left over from earlier testing / seeding) and,
// only with --apply, unassigns it while keeping a closed advisor-history entry. Nothing is deleted.
//
//   node server/scripts/cleanupNormalStudentAdvisors.mjs           # dry run: prints what would change
//   node server/scripts/cleanupNormalStudentAdvisors.mjs --apply   # performs the change
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import StudentProfile, { closeAdvisorHistory, syncStudentSearchProfiles } from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const apply = process.argv.includes('--apply');

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const normalUsers = await User.find({ role: 'normal-student' }).select('_id email').lean();
  const emailById = new Map(normalUsers.map((user) => [String(user._id), user.email]));
  const profiles = await StudentProfile.find({
    user: { $in: normalUsers.map(({ _id }) => _id) },
    advisor: { $ne: null },
  });

  console.log(`${apply ? 'Applying' : 'Dry run'} on database "${env.mongoDbName}": ${profiles.length} normal student(s) with an advisor.`);
  const now = new Date();
  for (const profile of profiles) {
    console.log(`  - ${profile.studentId} <${emailById.get(String(profile.user))}> advisor ${profile.advisor}`);
    if (!apply) continue;
    closeAdvisorHistory(profile, profile.advisor, now, 'not_an_advising_student');
    profile.advisor = null;
    await profile.save();
    await User.updateOne({ _id: profile.user }, { $set: { advisor: null, advisorEmail: null } });
  }
  if (apply && profiles.length) {
    await syncStudentSearchProfiles(await StudentProfile.find({ _id: { $in: profiles.map(({ _id }) => _id) } }).lean());
  }
  if (!apply && profiles.length) console.log('No changes made. Re-run with --apply to unassign them.');
} finally {
  await mongoose.disconnect();
}
