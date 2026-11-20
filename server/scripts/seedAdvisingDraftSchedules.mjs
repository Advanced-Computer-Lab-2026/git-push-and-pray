// Seed data for Reqs 75-78 (slot management): a draft Schedule for every advising student.
// Each student gets up to 3 published courses of the seed term, in a different state:
//   course 1: lecture + tutorial + lab assigned   (try Change / Remove)
//   course 2: lecture only                        (try Assign for the missing types)
//   course 3: nothing assigned                    (try Assign)
// Assigned slots never overlap, and each one takes a real seat (assignedStudentsCount + 1).
// Safe to re-run: students that already have a draft Schedule are skipped; nothing is deleted.
//
//   npm run seed:advising-drafts --workspace=@guc-schedule/server              # dry run: prints the plan
//   npm run seed:advising-drafts --workspace=@guc-schedule/server -- --apply   # writes it
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

void Course; // registers the model for populate()
void User;
const apply = process.argv.includes('--apply');
const SEED_TERM = { academicYear: '2026/2027', season: 'Spring' };
const COURSES_PER_STUDENT = 3;
const TYPES = ['lecture', 'tutorial', 'lab'];
const PLAN = [TYPES, ['lecture'], []]; // slot types to assign per course, in order

const minutes = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
};
const overlaps = (a, b) =>
  a.day === b.day && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);

// Same atomic guard the API uses: take a seat only while assigned < capacity.
const reserveSeat = (offeringId, slotId) =>
  CourseOffering.findOneAndUpdate(
    {
      _id: offeringId,
      $expr: {
        $anyElementTrue: {
          $map: {
            input: '$slots',
            as: 's',
            in: { $and: [{ $eq: ['$$s._id', slotId] }, { $lt: [{ $ifNull: ['$$s.assignedStudentsCount', 0] }, '$$s.capacity'] }] },
          },
        },
      },
    },
    { $inc: { 'slots.$[s].assignedStudentsCount': 1 } },
    { arrayFilters: [{ 's._id': slotId }], new: true },
  ).lean();

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const term =
    (await AcademicTerm.findOne(SEED_TERM).lean()) ||
    (await AcademicTerm.findOne().sort({ createdAt: -1 }).lean());
  if (!term) throw new Error('No academic term found. Run the dev seed first.');

  const offerings = await CourseOffering.find({ term: term._id, published: true, 'slots.0': { $exists: true } })
    .populate('course', 'code')
    .sort({ _id: 1 })
    .lean();
  if (offerings.length === 0) throw new Error('No published offerings for the term. Run the dev seed first.');

  const profiles = await StudentProfile.find({ studentType: 'Advising Student' }).populate('user', 'email').lean();
  console.info(`${apply ? 'APPLY' : 'DRY RUN'}: term ${term.season} ${term.academicYear}, ${profiles.length} advising student(s), ${offerings.length} published offering(s)`);

  let created = 0;
  let seats = 0;
  for (const [index, profile] of profiles.entries()) {
    const label = profile.user?.email || profile.studentId;
    if (await Schedule.exists({ student: profile._id, status: 'draft' })) {
      console.info(`  skip  ${label}: already has a draft schedule`);
      continue;
    }

    const picked = Array.from(
      { length: Math.min(COURSES_PER_STUDENT, offerings.length) },
      (_, n) => offerings[(index + n) % offerings.length],
    );
    const taken = []; // slots already in this student's draft, to avoid overlaps
    const entries = [];
    const summary = [];

    for (const [n, offering] of picked.entries()) {
      const assignedSlots = [];
      for (const type of PLAN[n] ?? []) {
        const candidate = offering.slots.find(
          (slot) =>
            slot.componentType === type &&
            Number(slot.assignedStudentsCount || 0) < slot.capacity &&
            !taken.some((other) => overlaps(slot, other)),
        );
        if (!candidate) continue;
        if (apply && !(await reserveSeat(offering._id, candidate._id))) continue;
        taken.push(candidate);
        assignedSlots.push(candidate._id);
        seats += 1;
      }
      entries.push({ courseOffering: offering._id, assignedSlots });
      summary.push(`${offering.course?.code ?? offering._id}[${assignedSlots.length}]`);
    }

    if (apply) await Schedule.create({ student: profile._id, term: term._id, status: 'draft', entries });
    created += 1;
    console.info(`  ${apply ? 'saved' : 'plan '} ${label}: ${summary.join(', ')}`);
  }
  console.info(`Done: ${created} draft schedule(s), ${seats} seat(s) ${apply ? 'taken' : 'would be taken'}.`);
  if (!apply) console.info('Dry run only. Re-run with --apply to write.');
} finally {
  await mongoose.disconnect();
}
