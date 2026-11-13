import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import RemovalRequest from '../src/models/RemovalRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

/**
 * Idempotent dev seed for Reqs 61, 63, 64-69:
 * Ensures a few seeded advising students have failed/unattended CourseRecords and
 * sample Pending/Approved/Rejected RemovalRequests so Coordinator & Advisor UIs can be tested.
 */
async function run() {
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  const [term, coordinator, advisors, profiles, courses] = await Promise.all([
    AcademicTerm.findOne().sort({ createdAt: -1 }).lean(),
    User.findOne({ role: 'coordinator' }).lean(),
    User.find({ role: 'advisor' }).sort({ email: 1 }).lean(),
    StudentProfile.find({ studentType: 'Advising Student' }).sort({ studentId: 1 }).limit(5).lean(),
    Course.find().sort({ code: 1 }).limit(6).lean(),
  ]);

  if (!term || advisors.length === 0 || profiles.length === 0 || courses.length === 0) {
    console.info('Missing base seed data. Run `npm run seed:dev --workspace=@guc-schedule/server` first.');
    return;
  }

  let createdRecords = 0;
  let createdRequests = 0;

  for (let i = 0; i < Math.min(3, profiles.length); i += 1) {
    const profile = profiles[i];
    const course = courses[i % courses.length];
    const advisor = advisors[i % advisors.length];

    const recordFilter = { student: profile._id, course: course._id, term: term._id, attemptType: 'regular' };
    if (!(await CourseRecord.exists(recordFilter))) {
      await CourseRecord.create({
        ...recordFilter,
        gradePercentage: i % 2 === 0 ? 35 : null,
        mandatoryReasons: [i % 2 === 0 ? 'failed' : 'unattended'],
      });
      createdRecords += 1;
    }

    const status = i === 0 ? 'Pending' : i === 1 ? 'Approved' : 'Rejected';
    const existingReq = await RemovalRequest.exists({ student: profile._id, course: course._id });
    if (!existingReq) {
      await RemovalRequest.create({
        student: profile._id,
        course: course._id,
        advisor: profile.advisor || advisor._id,
        category: 'makeup_eligibility',
        makeupType: 'first-makeup',
        reason: `Sample ${status.toLowerCase()} removal request for ${course.code}`,
        status,
        ...(status !== 'Pending'
          ? {
              responseNote:
                status === 'Approved'
                  ? 'Verified makeup eligibility with examination office.'
                  : 'Student does not meet deferral/makeup removal criteria.',
              reviewedBy: coordinator?._id ?? null,
              reviewedAt: new Date(),
            }
          : {}),
      });
      if (status === 'Approved') {
        await StudentProfile.updateOne(
          { _id: profile._id },
          { $addToSet: { approvedMandatoryCourseRemovals: course._id } },
        );
      }
      createdRequests += 1;
    }
  }

  console.info(`Done: ${createdRecords} course record(s) and ${createdRequests} removal request(s) created.`);
}

run()
  .catch((error) => {
    console.error('Seed mandatory removal requests failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

