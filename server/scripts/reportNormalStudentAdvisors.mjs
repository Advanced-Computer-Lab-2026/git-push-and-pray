// READ-ONLY report for Req 14: normal students that currently have an advisor assigned
// (left over from earlier testing / seeding). Nothing is written or deleted.
//
//   node server/scripts/reportNormalStudentAdvisors.mjs
//
// To fix the rows it lists, review them, then run cleanupNormalStudentAdvisors.mjs.
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const normalUsers = await User.find({ role: 'normal-student' }).select('_id fullName email').lean();
  const byId = new Map(normalUsers.map((user) => [String(user._id), user]));
  const profiles = await StudentProfile.find({
    user: { $in: normalUsers.map(({ _id }) => _id) },
    advisor: { $ne: null },
  })
    .populate('advisor', 'fullName email')
    .select('studentId user advisor advisorHistory')
    .lean();
  const usersWithAdvisorField = await User.countDocuments({ role: 'normal-student', advisor: { $ne: null } });

  console.log(`Database: ${env.mongoDbName}`);
  console.log(`Normal-student profiles with an advisor assigned: ${profiles.length}`);
  for (const profile of profiles) {
    const user = byId.get(String(profile.user));
    console.log(
      `  - ${profile.studentId}  ${user?.fullName} <${user?.email}>  advisor: ${profile.advisor?.fullName || profile.advisor} <${profile.advisor?.email || '?'}>  history entries: ${(profile.advisorHistory || []).length}`,
    );
  }
  console.log(`Normal-student user accounts with the mirrored advisor field set: ${usersWithAdvisorField}`);
} finally {
  await mongoose.disconnect();
}
