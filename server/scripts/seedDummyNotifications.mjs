// Req 5 test data: DUMMY notifications for one seeded account of every role, so "mark as read"
// (single and all) can be tested in the Notifications tab and the header bell.
//
// Every dummy document carries `dummySeed: "req5-dummy-notifications"` (written through the
// native driver, the Notification model itself is unchanged), which makes them easy to find
// and remove. Mails (Req 13) are never touched.
//
//   npm run seed:notifications --workspace=@guc-schedule/server            # insert missing dummies (idempotent)
//   npm run seed:notifications --workspace=@guc-schedule/server -- --reset # also restore the original read/unread states
//   npm run seed:notifications --workspace=@guc-schedule/server -- --remove # delete every dummy notification
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import Notification, { NOTIFICATION_CATEGORIES } from '../src/models/Notification.js';
import User from '../src/models/User.js';

const DUMMY_TAG = 'req5-dummy-notifications';
const reset = process.argv.includes('--reset');
const remove = process.argv.includes('--remove');

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000);
const HOUR = 60;
const DAY = 24 * HOUR;

// [key, title, message, category, link, isRead, minutes ago]
const DUMMIES = {
  'seif.ashraf@student.guc.edu.eg': [
    ['n1', 'Your Winter schedule is ready', 'Your standard schedule group has been processed. Open My Schedule to see your weekly calendar.', 'schedule', '/schedules', false, 12],
    ['n2', 'Swap request window closes soon', 'Group swap requests for this term close in 3 days.', 'schedule', '/swap-groups', false, 3 * HOUR],
    ['n3', 'Room change: CSEN 301 lecture', 'Thursday\'s CSEN 301 lecture moves to H-12 starting next week.', 'academic', '/my-courses', false, DAY + 2 * HOUR],
    ['n4', 'Course details updated', 'Instructor information was added for two of your courses.', 'academic', '/my-courses', true, 3 * DAY],
    ['n5', 'Profile check', 'Please confirm that your GUC email and major are correct.', 'system', '/profile', true, 6 * DAY],
    ['n6', 'Welcome to the schedule portal', 'You can view your schedule, course details and swap groups here.', 'system', '/dashboard', true, 14 * DAY],
  ],
  'ahmed.hassan@student.guc.edu.eg': [
    ['n1', 'Draft schedule ready for review', 'Your advisor finished your draft schedule. Review it and accept or request changes.', 'advising', '/schedules', false, 25],
    ['n2', 'Scheduling preferences deadline', 'Submit your scheduling preferences before the advising deadline.', 'advising', '/preferences', false, 5 * HOUR],
    ['n3', 'Message from your advisor', 'Please check your mails for a note about your remaining courses.', 'advising', '/mails', false, DAY + 4 * HOUR],
    ['n4', 'Makeup result published', 'A First Makeup result was added to your transcript.', 'academic', '/transcript', false, 2 * DAY],
    ['n5', 'Wallet refund credited', 'A refund of 1,000 EGP was added to your wallet.', 'system', '/wallet', true, 4 * DAY],
    ['n6', 'Academic history updated', 'Your completed courses and credit hours were updated.', 'academic', '/academic-history', true, 9 * DAY],
    ['n7', 'Welcome to advising', 'You are an advising student this term. Your advisor will prepare your schedule.', 'system', '/advising', true, 20 * DAY],
  ],
  'seed.advisor1@guc.edu.eg': [
    ['n1', 'New advisee assigned', 'Salma Youssef (52-10002) was assigned to you.', 'advising', '/advisor/students', false, 40],
    ['n2', 'Student accepted a draft', 'Adham Wael accepted the draft schedule you prepared.', 'advising', '/advisor/students', false, 6 * HOUR],
    ['n3', 'Change request pending', 'An advisee requested a slot change on their draft schedule.', 'advising', '/advisor/students', false, DAY + HOUR],
    ['n4', 'Mandatory course list updated', 'Failed and unattended course lists were refreshed for this term.', 'academic', '/advisors/courses', true, 3 * DAY],
    ['n5', 'Advising deadline reminder', 'Drafts for your advisees are due before the advising deadline.', 'schedule', '/schedules', true, 5 * DAY],
    ['n6', 'Welcome, advisor', 'Use the Advisees tab to search and open your advising students.', 'system', '/dashboard', true, 15 * DAY],
  ],
  'seed.coordinator@guc.edu.eg': [
    ['n1', 'Template published', 'The CS semester 5 schedule template was published.', 'schedule', '/catalogue/templates', false, 18],
    ['n2', 'Unassigned advising students', '2 advising students do not have an advisor yet.', 'advising', '/assign-advisor', false, 2 * HOUR],
    ['n3', 'Advisor removed from advising', 'An advisor was removed; their advisees need a new advisor.', 'advising', '/advisors', false, DAY + 3 * HOUR],
    ['n4', 'Preferences submitted', '9 advising students submitted their scheduling preferences.', 'advising', '/advising', false, 2 * DAY],
    ['n5', 'Catalogue import finished', '65 curriculum courses were imported from the sheet.', 'academic', '/catalogue', true, 4 * DAY],
    ['n6', 'Term dates updated', 'The Winter 2026/2027 advising deadline was updated.', 'system', '/dashboard', true, 8 * DAY],
  ],
  'seed.admin@guc.edu.eg': [
    ['n1', 'Account reactivated', 'Habiba Tamer\'s account was reactivated.', 'system', '/students', false, 30],
    ['n2', 'Course import completed', 'The curriculum import finished: 0 errors, 65 courses.', 'academic', '/admin/courses/import', false, 4 * HOUR],
    ['n3', 'New term created', 'The Spring 2026/2027 term was created.', 'system', '/catalogue', false, DAY + 5 * HOUR],
    ['n4', 'Offerings published', '12 course offerings were published for Winter 2026/2027.', 'schedule', '/catalogue', true, 3 * DAY],
    ['n5', 'Security notice', 'Remember to deactivate accounts of students who withdrew.', 'system', '/students', true, 7 * DAY],
    ['n6', 'Welcome, administrator', 'Manage students, terms and the course catalogue from here.', 'system', '/dashboard', true, 16 * DAY],
  ],
};

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const collection = Notification.collection;

  if (remove) {
    const result = await collection.deleteMany({ dummySeed: DUMMY_TAG });
    console.log(`Removed ${result.deletedCount} dummy notification(s) tagged "${DUMMY_TAG}".`);
  } else {
    const summary = [];
    for (const [email, rows] of Object.entries(DUMMIES)) {
      const user = await User.findOne({ email }).select('role').lean();
      if (!user) {
        summary.push({ email, skipped: 'account not found' });
        continue;
      }
      let inserted = 0;
      for (const [key, title, message, category, link, isRead, minutes] of rows) {
        if (!NOTIFICATION_CATEGORIES.includes(category)) throw new Error(`bad category ${category}`);
        const createdAt = minutesAgo(minutes);
        const state = { isRead, readAt: isRead ? createdAt : null };
        const result = await collection.updateOne(
          { recipient: user._id, dummySeed: DUMMY_TAG, dummyKey: key },
          {
            $setOnInsert: { title, message, category, link, createdAt, updatedAt: createdAt, ...(reset ? {} : state) },
            ...(reset ? { $set: state } : {}),
          },
          { upsert: true },
        );
        inserted += result.upsertedCount;
      }
      const unread = await Notification.countDocuments({ recipient: user._id, isRead: false });
      summary.push({ email, role: user.role, dummies: rows.length, inserted, unreadNow: unread });
    }
    console.table(summary);
    console.log(`Dummy notifications are tagged dummySeed="${DUMMY_TAG}". Remove them with --remove.`);
  }
} finally {
  await mongoose.disconnect();
}
