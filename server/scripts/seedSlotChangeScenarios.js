import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';

void User;

const dryRun = process.argv.includes('--dry-run') || !process.argv.includes('--apply');
const TERM_ID = '6b10abd4cb63864a3e75779e';
const STATES = [
  'Not Started',
  'Draft',
  'Pending Approval',
  'Ready for Student Review',
  'Awaiting Payment Choice',
  'Processed',
];

const minutes = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
};

const overlaps = (a, b) =>
  a.day === b.day &&
  minutes(a.startTime) < minutes(b.endTime) &&
  minutes(b.startTime) < minutes(a.endTime);

const stableRequestFilter = (profile, termId, courseCode, componentType, currentSlot, status, preferenceNote) => ({
  studentProfile: profile._id,
  term: termId,
  courseCode,
  componentType,
  'currentSlot.day': currentSlot.day,
  'currentSlot.startTime': currentSlot.startTime,
  'currentSlot.endTime': currentSlot.endTime,
  status,
  preferenceNote,
});

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const term = await AcademicTerm.findOne({
    _id: new mongoose.Types.ObjectId(TERM_ID),
    academicYear: '2025/2026',
    season: 'Winter',
  }).lean();
  if (!term) throw new Error('Required term Winter 2025/2026 (id 6b10abd4cb63864a3e75779e) was not found.');

  const offerings = await CourseOffering.find({ term: term._id, published: true, 'slots.0': { $exists: true } })
    .populate('course', 'code name creditHours')
    .sort({ _id: 1 })
    .lean();

  const profiles = await StudentProfile.find({
    studentType: /advis/i,
  }).sort({ studentId: 1 }).lean();

  const selected = {};
  console.info(`${dryRun ? 'DRY RUN' : 'APPLY'}: Winter 2025/2026 (${term._id})`);

  for (const state of STATES) {
    const matches = profiles.filter((profile) => profile.workflowStatus === state).slice(0, 2);
    selected[state] = matches;
    if (matches.length < 2) {
      console.info(`SHORTFALL ${state}: found ${matches.length}, need 2; creating 0`);
    } else {
      console.info(`SELECTED ${state}: ${matches.map((profile) => profile.studentId).join(', ')}`);
    }
  }

  let scheduleWrites = 0;
  let requestWrites = 0;
  let slotWrites = 0;

  const buildFallbackCopy = (chosenOfferings) => {
    const taken = [];
    const courses = [];
    const entries = [];

    for (const offering of chosenOfferings) {
      if (!offering.course) continue;
      const lecture = offering.slots.find((slot) =>
        slot.componentType === 'lecture' &&
        Number(slot.assignedStudentsCount || 0) < Number(slot.capacity) &&
        !taken.some((other) => overlaps(slot, other)),
      );
      const tutorial = offering.slots.find((slot) =>
        slot.componentType === 'tutorial' &&
        Number(slot.assignedStudentsCount || 0) < Number(slot.capacity) &&
        !taken.some((other) => overlaps(slot, other)),
      );
      const chosenSlots = [lecture, tutorial].filter(Boolean);
      if (lecture) taken.push(lecture);
      if (tutorial) taken.push(tutorial);

      entries.push({
        courseOffering: offering._id,
        course: offering.course._id,
        isMandatory: false,
        assignedSlots: chosenSlots.map((slot) => slot._id),
      });
      courses.push({
        courseCode: offering.course.code,
        courseName: offering.course.name,
        creditHours: offering.course.creditHours ?? 0,
        slots: chosenSlots.map((slot) => ({
          type: slot.componentType,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.location,
          instructor: null,
        })),
      });
    }

    return { courses, entries };
  };

  for (const state of ['Ready for Student Review', 'Processed']) {
    for (const profile of selected[state]) {
      let copy = await StudentSchedule.findOne({ studentProfile: profile._id, termId: term._id }).lean();
      let schedule = await Schedule.findOne({ student: profile._id, term: term._id }).lean();

      if (!copy) {
        if (offerings.length < 7) {
          console.info(`SHORTFALL SCHEDULE ${profile.studentId}: found ${offerings.length} published Winter offerings, need 7; fallback not created`);
          continue;
        }
        const fallback = buildFallbackCopy(offerings.slice(0, 7));
        const student = profile.user;
        copy = {
          student,
          studentProfile: profile._id,
          term: { academicYear: term.academicYear, season: term.season },
          termId: term._id,
          groupNumber: 'Advising',
          status: state,
          courses: fallback.courses,
        };

        console.info(`  PLAN StudentSchedule ${profile.studentId}: build 7-offering copy (${fallback.entries.length} courses)`);
        if (!dryRun) {
          copy = await StudentSchedule.findOneAndUpdate(
            { studentProfile: profile._id, termId: term._id },
            { $set: copy },
            { upsert: true, new: true, setDefaultsOnInsert: true },
          ).lean();
          scheduleWrites += 1;
        }

        if (!schedule) {
          const scheduleStatus = state === 'Processed' ? 'processed' : 'ready_for_student_review';
          const scheduleDoc = {
            student: profile._id,
            term: term._id,
            status: scheduleStatus,
            slotChangeRequestsOpen: state === 'Ready for Student Review',
            entries: fallback.entries,
          };
          console.info(`  PLAN Schedule ${profile.studentId}: create ${scheduleStatus} fallback`);
          if (!dryRun) {
            schedule = await Schedule.findOneAndUpdate(
              { student: profile._id, term: term._id },
              { $set: scheduleDoc },
              { upsert: true, new: true, setDefaultsOnInsert: true },
            ).lean();
            scheduleWrites += 1;
          } else {
            schedule = { _id: null };
          }
        }
      } else {
        console.info(`  OK StudentSchedule ${profile.studentId}: existing ${copy.status}`);
        if (!dryRun && copy.status !== state) {
          copy = await StudentSchedule.findOneAndUpdate(
            { _id: copy._id },
            { $set: { status: state } },
            { new: true },
          ).lean();
          scheduleWrites += 1;
        } else if (dryRun && copy.status !== state) {
          console.info(`  PLAN StudentSchedule ${profile.studentId}: set status ${state} (was ${copy.status})`);
        }
        if (!schedule) {
          const scheduleStatus = state === 'Processed' ? 'processed' : 'ready_for_student_review';
          const scheduleDoc = {
            student: profile._id,
            term: term._id,
            status: scheduleStatus,
            slotChangeRequestsOpen: state === 'Ready for Student Review',
            entries: (copy.courses || []).map((course) => {
              const offering = offerings.find((item) => item.course?.code === course.courseCode);
              return offering ? {
                courseOffering: offering._id,
                course: offering.course._id,
                isMandatory: false,
                assignedSlots: (course.slots || []).map((slot) =>
                  (offering.slots.find((realSlot) =>
                    realSlot.componentType === slot.type &&
                    realSlot.groupNumber === slot.groupNumber &&
                    realSlot.day === slot.day &&
                    realSlot.startTime === slot.startTime &&
                    realSlot.endTime === slot.endTime,
                  ) || {})._id,
                ).filter(Boolean),
              } : null;
            }).filter(Boolean),
          };
          console.info(`  PLAN Schedule ${profile.studentId}: create ${scheduleStatus} from existing StudentSchedule`);
          if (!dryRun) {
            schedule = await Schedule.findOneAndUpdate(
              { student: profile._id, term: term._id },
              { $set: scheduleDoc },
              { upsert: true, new: true, setDefaultsOnInsert: true },
            ).lean();
            scheduleWrites += 1;
          } else {
            schedule = { _id: null };
          }
        } else if (state === 'Ready for Student Review' && schedule.status !== 'ready_for_student_review') {
          console.info(`  PLAN Schedule ${profile.studentId}: set status ready_for_student_review (was ${schedule.status})`);
          if (!dryRun) {
            schedule = await Schedule.findOneAndUpdate(
              { _id: schedule._id, status: { $ne: 'processed' } },
              { $set: { status: 'ready_for_student_review', slotChangeRequestsOpen: true } },
              { new: true },
            ).lean();
            if (schedule) scheduleWrites += 1;
          }
        } else if (state === 'Processed' && schedule.status === 'processed') {
          console.info(`  OK Schedule ${profile.studentId}: already processed; not changed`);
        }
      }

      if (state === 'Ready for Student Review' && schedule?._id) {
        // Requests are created below.
      }
      if (state === 'Processed') continue;

      if (!copy) continue;
      const scheduleId = schedule?._id;
      if (!scheduleId) {
        if (!dryRun) throw new Error(`Missing Schedule _id for Ready student ${profile.studentId}.`);
      }

      const availableCourses = (copy.courses || []).filter((course) => (course.slots || []).length);
      if (!availableCourses.length) {
        console.info(`  SHORTFALL REQUESTS ${profile.studentId}: no assigned course slots in StudentSchedule`);
        continue;
      }

      const findReplacement = (kind, currentSlot) => {
        const scheduledSlots = availableCourses.flatMap((course) => course.slots || []);
        let candidates = [];
        for (const offering of offerings) {
          if (!offering.course) continue;
          for (const slot of offering.slots || []) {
            if (slot.componentType !== currentSlot.type) continue;
            candidates.push({ offering, slot });
          }
        }

        if (kind === 'clash') {
          const clash = candidates.find(({ slot }) =>
            slot._id &&
            !(slot.day === currentSlot.day && slot.startTime === currentSlot.startTime && slot.endTime === currentSlot.endTime) &&
            scheduledSlots.some((assigned) =>
              assigned.day !== undefined &&
              assigned.startTime !== undefined &&
              overlaps(slot, assigned),
            ),
          );
          if (clash) return clash;
        }

        if (kind === 'full') {
          const full = candidates.find(({ slot }) =>
            slot._id &&
            !(slot.day === currentSlot.day && slot.startTime === currentSlot.startTime && slot.endTime === currentSlot.endTime),
          );
          if (full) return full;
        }

        return candidates.find(({ slot }) =>
          slot._id &&
          !(slot.day === currentSlot.day && slot.startTime === currentSlot.startTime && slot.endTime === currentSlot.endTime),
        ) || null;
      };

      const makeRequests = async (course, slot) => {
        const currentSlot = {
          type: slot.type,
          groupNumber: slot.groupNumber ?? null,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room ?? null,
          instructor: slot.instructor ?? null,
        };
        const requestPlan = [
          { kind: 'clash', status: 'Pending' },
          { kind: 'full', status: 'Pending' },
          { kind: 'normal', status: 'Approved' },
          { kind: 'normal', status: 'Rejected' },
          { kind: 'normal', status: 'Withdrawn' },
        ].map(async (spec, index) => {
          let replacement = null;
          if (spec.kind === 'full') {
            const found = findReplacement('full', currentSlot);
            if (found) {
              replacement = found;
              console.info(`  PLAN Slot capacity ${found.offering._id}/${found.slot._id}: capacity=1, assignedStudentsCount=1`);
              if (!dryRun) {
                await CourseOffering.updateOne(
                  { _id: found.offering._id, 'slots._id': found.slot._id },
                  { $set: {
                    'slots.$.capacity': 1,
                    'slots.$.assignedStudentsCount': 1,
                  } },
                );
                slotWrites += 1;
              }
            }
          } else if (spec.kind === 'clash') {
            replacement = findReplacement('clash', currentSlot);
          } else {
            replacement = findReplacement('normal', currentSlot);
          }

          if (replacement) {
            const { slot: replacementSlot } = replacement;
            return {
              student: profile.user,
              studentProfile: profile._id,
              schedule: scheduleId,
              term: term._id,
              courseCode: course.courseCode,
              courseName: course.courseName,
              componentType: currentSlot.type,
              currentSlot,
              preferenceNote: `Seeded ${spec.status.toLowerCase()} ${spec.kind} scenario`,
              status: spec.status,
              replacementSlotId: replacementSlot._id,
              replacementSlot: {
                groupNumber: replacementSlot.groupNumber,
                day: replacementSlot.day,
                startTime: replacementSlot.startTime,
                endTime: replacementSlot.endTime,
                room: replacementSlot.location,
              },
              ...(spec.status === 'Withdrawn' ? { withdrawnAt: new Date() } : {}),
              index,
            };
          }
          return null;
        });
        const planned = await Promise.all(requestPlan);
        return planned.filter(Boolean);
      };

      for (const course of availableCourses) {
        for (const slot of course.slots || []) {
          const requests = await makeRequests(course, slot);
          for (const request of requests) {
            const filter = stableRequestFilter(
              profile,
              term._id,
              request.courseCode,
              request.componentType,
              request.currentSlot,
              request.status,
              request.preferenceNote,
            );
            console.info(`  PLAN Request ${profile.studentId}: ${request.status} ${request.courseCode}/${request.componentType} replacement=${request.replacementSlotId}`);
            if (!dryRun) {
              await mongoose.connection.db.collection('slotchangerequests').updateOne(
                filter,
                {
                  $set: {
                    student: request.student,
                    studentProfile: request.studentProfile,
                    schedule: request.schedule,
                    term: request.term,
                    courseCode: request.courseCode,
                    courseName: request.courseName,
                    componentType: request.componentType,
                    currentSlot: request.currentSlot,
                    preferenceNote: request.preferenceNote,
                    status: request.status,
                    replacementSlotId: request.replacementSlotId,
                    replacementSlot: request.replacementSlot,
                    ...(request.withdrawnAt ? { withdrawnAt: request.withdrawnAt } : { withdrawnAt: null }),
                    seedStableKey: `${profile._id}:${term._id}:${request.courseCode}:${request.componentType}:${request.currentSlot.day}:${request.currentSlot.startTime}:${request.currentSlot.endTime}`,
                  },
                },
                { upsert: true },
              );
              requestWrites += 1;
            }
          }
          break;
        }
        break;
      }
    }
  }

  if (!dryRun) {
    for (const profile of selected['Ready for Student Review']) {
      const pendingCount = await mongoose.connection.db.collection('slotchangerequests').countDocuments({
        studentProfile: profile._id,
        term: term._id,
        status: 'Pending',
      });
      if (pendingCount) {
        await StudentProfile.updateOne(
          { _id: profile._id },
          { $addToSet: { pendingRequestTypes: 'Slot Change' } },
        );
      }
    }
  }

  const dbCounts = {};
  for (const state of STATES) {
    dbCounts[state] = selected[state].length;
  }

  console.info(`Done: selected counts ${JSON.stringify(dbCounts)}; planned/written schedule changes=${scheduleWrites}; request writes=${requestWrites}; slot writes=${slotWrites}`);

  if (!dryRun) {
    const statusCounts = await mongoose.connection.db.collection('slotchangerequests').aggregate([
      { $match: { term: term._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
    console.info(`Database slot-change counts for Winter 2025/2026: ${statusCounts.map((item) => `${item._id}=${item.count}`).join(', ') || 'none'}`);

    for (const state of STATES) {
      console.info(`Database selected ${state}: ${selected[state].length}`);
    }
  }
} finally {
  await mongoose.disconnect();
}
