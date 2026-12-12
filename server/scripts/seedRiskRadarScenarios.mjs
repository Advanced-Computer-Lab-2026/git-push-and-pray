/* global console */
// Feature 4 (Student Risk Radar) demo seed.
// Idempotent (safe to re-run): configures 10 seeded advising students across Critical, High, Medium, and Low risk.
//   npm run seed:risk --workspace=@guc-schedule/server
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import GraduationPlan from '../src/models/GraduationPlan.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedulingPreference from '../src/models/StudentSchedulingPreference.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const activeTerm =
    (await AcademicTerm.findOne({ status: 'Active' }).sort({ createdAt: -1 })) ||
    (await AcademicTerm.findOne().sort({ createdAt: -1 }));
  if (!activeTerm) throw new Error('No academic term found. Run seed:dev first.');

  // Ensure advisingDeadline is within 5 days so unfinished schedules surface on Risk Radar.
  await AcademicTerm.updateOne(
    { _id: activeTerm._id },
    { $set: { 'dates.advisingDeadline': new Date(Date.now() + 5 * 24 * 60 * 60 * 1000) } },
  );

  const csen301 = await Course.findOne({ code: 'CSEN 301' }).lean();
  const csen602 = await Course.findOne({ code: 'CSEN 602' }).lean();
  const advisor = await User.findOne({ role: 'advisor', accountStatus: 'active' }).lean();

  const profilesConfig = [
    // Critical #1: 2 consecutive probation semesters (termination warning)
    {
      email: 'hassan.mahmoud@student.guc.edu.eg',
      gpa: 3.92,
      academicStanding: 'Probation',
      consecutiveProbationSemesters: 2,
      graduatingWithinYear: true,
      scheduleStatus: 'Draft',
      preferences: false,
    },
    // Critical #2: 2 consecutive probation + failed course
    {
      email: 'farida.nasser@student.guc.edu.eg',
      gpa: 4.1,
      academicStanding: 'Probation',
      consecutiveProbationSemesters: 2,
      graduatingWithinYear: true,
      scheduleStatus: 'Not Started',
      preferences: false,
      failedCourse: csen301,
    },
    // High #1: blocking failed course (CSEN 301) + unpaid approved extra hours
    {
      email: 'omar.khaled@student.guc.edu.eg',
      gpa: 2.95,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Draft',
      preferences: false,
      failedCourse: csen301,
      awaitingExtraHours: true,
    },
    // High #2: first probation + unfinished schedule
    {
      email: 'laila.fawzy@student.guc.edu.eg',
      gpa: 3.75,
      academicStanding: 'Probation',
      consecutiveProbationSemesters: 1,
      scheduleStatus: 'Draft',
      preferences: false,
    },
    // High #3: unattended course + high watch GPA
    {
      email: 'jana.hesham@student.guc.edu.eg',
      gpa: 3.35,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      graduatingWithinYear: true,
      scheduleStatus: 'Reopened',
      preferences: false,
      unattendedCourse: csen602,
    },
    // Medium #1
    {
      email: 'nour.ibrahim@student.guc.edu.eg',
      gpa: 2.85,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Draft',
      preferences: false,
    },
    // Medium #2
    {
      email: 'salma.youssef@student.guc.edu.eg',
      gpa: 2.35,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Ready for Student Review',
      preferences: true,
    },
    // Medium #3
    {
      email: 'mariam.sherif@student.guc.edu.eg',
      gpa: 2.9,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Processed',
      preferences: true,
    },
    // Low #1
    {
      email: 'ahmed.hassan@student.guc.edu.eg',
      gpa: 1.65,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Processed',
      preferences: true,
    },
    // Low #2 (healthy baseline)
    {
      email: 'ziad.ramy@student.guc.edu.eg',
      gpa: 1.35,
      academicStanding: 'Good Standing',
      consecutiveProbationSemesters: 0,
      scheduleStatus: 'Processed',
      preferences: true,
    },
  ];

  let updated = 0;
  for (const cfg of profilesConfig) {
    const user = await User.findOne({ email: cfg.email, role: 'advising-student' });
    const profile = user && (await StudentProfile.findOne({ user: user._id }));
    if (!profile) {
      console.log(`skip ${cfg.email}: not found`);
      continue;
    }

    await StudentProfile.updateOne(
      { _id: profile._id },
      {
        $set: {
          gpa: cfg.gpa,
          academicStanding: cfg.academicStanding,
          consecutiveProbationSemesters: cfg.consecutiveProbationSemesters,
          graduatingWithinYear: Boolean(cfg.graduatingWithinYear),
          scheduleStatus: cfg.scheduleStatus,
          ...(cfg.gpa >= 3.7 && advisor && !profile.advisor ? { advisor: advisor._id } : {}),
        },
      },
    );

    if (cfg.scheduleStatus === 'Processed' || cfg.scheduleStatus === 'Draft' || cfg.scheduleStatus === 'Reopened') {
      const mappedStatus = cfg.scheduleStatus === 'Reopened' ? 'Draft' : cfg.scheduleStatus;
      await Schedule.updateOne(
        { student: profile._id, term: activeTerm._id },
        {
          $set: {
            status: mappedStatus,
            reopenedAt: cfg.scheduleStatus === 'Reopened' ? new Date() : null,
          },
          $setOnInsert: { entries: [] },
        },
        { upsert: true },
      );
    }

    if (cfg.preferences) {
      await StudentSchedulingPreference.updateOne(
        { student: user._id },
        { $set: { status: 'submitted' } },
        { upsert: true },
      );
    }

    if (cfg.failedCourse) {
      await CourseRecord.updateOne(
        { student: profile._id, course: cfg.failedCourse._id, term: activeTerm._id, attemptType: 'regular' },
        { $set: { gradePercentage: 38, mandatoryReasons: ['failed'] } },
        { upsert: true },
      );
    }

    if (cfg.unattendedCourse) {
      await CourseRecord.updateOne(
        { student: profile._id, course: cfg.unattendedCourse._id, term: activeTerm._id, attemptType: 'regular' },
        { $set: { gradePercentage: null, mandatoryReasons: ['unattended'] } },
        { upsert: true },
      );
    }

    if (cfg.awaitingExtraHours && csen602 && advisor) {
      const existingExtra = await ExtraHoursRequest.findOne({ studentProfile: profile._id, status: 'Awaiting Payment Choice' });
      if (!existingExtra) {
        await ExtraHoursRequest.create({
          student: user._id,
          studentProfile: profile._id,
          studentId: profile.studentId,
          advisor: profile.advisor || advisor._id,
          term: activeTerm._id,
          requestedCourses: [{ course: csen602._id, code: csen602.code, creditHours: csen602.creditHours || 4, pricePerHour: 150, subtotal: 600 }],
          totalHours: csen602.creditHours || 4,
          totalCost: 600,
          coordinatorDecision: 'Approved',
          status: 'Awaiting Payment Choice',
        });
      }
    }

    if (cfg.scheduleStatus === 'Processed' && cfg.gpa < 2.0 && advisor) {
      await GraduationPlan.updateOne(
        { student: profile._id },
        { $setOnInsert: { student: profile._id, advisor: profile.advisor || advisor._id, status: 'Accepted', terms: [], assignments: [] } },
        { upsert: true },
      );
    }

    updated += 1;
    console.log(`seeded risk scenario for ${cfg.email} (${profile.studentId})`);
  }

  console.log(`Done: ${updated} Risk Radar demo student(s) configured.`);
} finally {
  await mongoose.disconnect();
}
