// Reqs 4, 6, 14, 15 cleanup: normal students must have no advisor and no advisor history.
// Finds every link between a normal student and an advisor and, only with --apply, removes it:
//  - StudentProfile.advisor            -> null
//  - StudentProfile.advisorHistory     -> [] (history entries of normal students are removed)
//  - User.advisor / User.advisorEmail  -> null
//  - the derived StudentSearchProfile copy is re-synced
// Advising students are never touched. Safe to re-run: a second run finds nothing to change.
//
//   node server/scripts/cleanupNormalStudentAdvisors.mjs           # dry run: prints the affected records
//   node server/scripts/cleanupNormalStudentAdvisors.mjs --apply   # removes the links, then prints the after-state
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import StudentProfile, { StudentSearchProfile, syncStudentSearchProfiles } from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const apply = process.argv.includes('--apply');
const linkedUser = { $or: [{ advisor: { $ne: null } }, { advisorEmail: { $nin: [null, ''] } }] };
const linkedProfile = { $or: [{ advisor: { $ne: null } }, { 'advisorHistory.0': { $exists: true } }] };

async function report(label) {
  const normalUsers = await User.find({ role: 'normal-student' }).select('_id email advisor advisorEmail').lean();
  const ids = normalUsers.map(({ _id }) => _id);
  const emailById = new Map(normalUsers.map((user) => [String(user._id), user.email]));
  const profiles = await StudentProfile.find({ user: { $in: ids }, ...linkedProfile })
    .select('studentId user advisor advisorHistory')
    .lean();
  const users = normalUsers.filter((user) => user.advisor || user.advisorEmail);
  const searchProfiles = await StudentSearchProfile.countDocuments({ user: { $in: ids }, advisor: { $ne: null } });

  console.log(`\n${label}`);
  console.log(`  normal-student profiles with an advisor:         ${profiles.filter((p) => p.advisor).length}`);
  console.log(`  normal-student profiles with advisor history:    ${profiles.filter((p) => p.advisorHistory?.length).length}`
    + ` (${profiles.reduce((sum, p) => sum + (p.advisorHistory?.length || 0), 0)} entries)`);
  console.log(`  normal-student users with advisor/advisorEmail:  ${users.length}`);
  console.log(`  normal-student search profiles with an advisor:  ${searchProfiles}`);
  for (const profile of profiles) {
    console.log(`    - profile ${profile.studentId} <${emailById.get(String(profile.user))}> advisor=${profile.advisor || 'none'} history=${profile.advisorHistory?.length || 0}`);
  }
  for (const user of users) {
    console.log(`    - user <${user.email}> advisor=${user.advisor || 'none'} advisorEmail=${user.advisorEmail || 'none'}`);
  }
  return { ids, profiles };
}

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  console.log(`${apply ? 'Applying' : 'Dry run'} on database "${env.mongoDbName}"`);
  const { ids, profiles } = await report('BEFORE');

  if (!apply) {
    console.log('\nNo changes made. Re-run with --apply to remove these links.');
  } else {
    const profileResult = await StudentProfile.updateMany(
      { user: { $in: ids }, ...linkedProfile },
      { $set: { advisor: null, advisorHistory: [] } },
    );
    const userResult = await User.updateMany(
      { _id: { $in: ids }, role: 'normal-student', ...linkedUser },
      { $set: { advisor: null, advisorEmail: null } },
    );
    await syncStudentSearchProfiles(await StudentProfile.find({ user: { $in: ids } }).lean());
    console.log(`\nUpdated ${profileResult.modifiedCount} profile(s) and ${userResult.modifiedCount} user(s); ${profiles.length} profile(s) were linked.`);
    await report('AFTER');
  }
} finally {
  await mongoose.disconnect();
}
