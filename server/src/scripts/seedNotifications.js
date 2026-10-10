import mongoose from 'mongoose';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { env } from '../config/env.js';

/**
 * Seeds demo notifications for the accounts created by seedUsers.js.
 *
 * Run order:   node src/scripts/seedUsers.js   ->   node src/scripts/seedNotifications.js
 *
 * Educational note:
 * seedUsers.js deletes and recreates users, which gives them NEW ids. Notifications point to
 * user ids, so this script clears the old ones first and looks the users up by email.
 */

// Helper so the demo data has realistic timestamps ("10 mins ago", "Yesterday"...).
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000);

// email -> notifications for that account. `ago` is minutes before now; `isRead` defaults to false.
const DEMO_NOTIFICATIONS = {
  'karim.normal@student.guc.edu.eg': [
    { title: 'Standard schedule published', message: 'Your weekly schedule for this term is now available.', category: 'schedule', link: '/schedules', ago: 5 },
    { title: 'Swap window is open', message: 'You can now request a tutorial/lab group swap until the deadline.', category: 'schedule', link: '/requests', ago: 120 },
    { title: 'Course catalogue updated', message: 'New course offerings were added for next term.', category: 'academic', link: '/catalogue', ago: 1500 },
    { title: 'Welcome to the GUC Schedule Portal', message: 'Your account is active. Explore your profile and schedule.', category: 'system', link: '/settings', ago: 4000, isRead: true },
  ],
  'nour.advising@student.guc.edu.eg': [
    { title: 'Advising slot available', message: 'An advising slot with your advisor is open this week.', category: 'advising', link: '/advising', ago: 10 },
    { title: 'Preferences deadline approaching', message: 'Submit your course preferences before the advising deadline.', category: 'advising', link: '/advising', ago: 180 },
    { title: 'Academic standing review', message: 'Your standing was reviewed. Check your profile for details.', category: 'academic', link: '/settings', ago: 4300, isRead: true },
  ],
  'dr.sherif@guc.edu.eg': [
    { title: 'Schedule review requested', message: 'A student submitted an advising schedule for your review.', category: 'advising', link: '/advising', ago: 15 },
    { title: 'New advisee assigned', message: 'Two students were added to your advising list.', category: 'advising', link: '/students', ago: 2900 },
  ],
  'dr.mona@guc.edu.eg': [
    { title: 'Term dates published', message: 'Academic term dates were updated in the catalogue.', category: 'academic', link: '/catalogue', ago: 60 },
  ],
  'admin.guc@guc.edu.eg': [
    { title: 'System maintenance window', message: 'Scheduled maintenance is planned this weekend.', category: 'system', ago: 30 },
  ],
};

export async function seedNotifications() {
  console.log('Connecting to MongoDB for notification seeding...');
  await mongoose.connect(env.mongoUri);

  const emails = Object.keys(DEMO_NOTIFICATIONS);
  const users = await User.find({ email: { $in: emails } });

  if (users.length === 0) {
    console.warn('No seeded users found. Run "node src/scripts/seedUsers.js" first.');
    await mongoose.disconnect();
    return;
  }

  // Clean slate so re-running the script never creates duplicates.
  await Notification.deleteMany({});

  const documents = [];
  for (const user of users) {
    for (const item of DEMO_NOTIFICATIONS[user.email]) {
      const createdAt = minutesAgo(item.ago);
      documents.push({
        recipient: user._id,
        title: item.title,
        message: item.message,
        category: item.category,
        link: item.link ?? null,
        isRead: Boolean(item.isRead),
        readAt: item.isRead ? createdAt : null,
        createdAt, // explicit createdAt is kept by Mongoose, which lets us fake older notifications
      });
    }
  }

  await Notification.insertMany(documents);
  console.log(`✅ Seeded ${documents.length} notifications for ${users.length} users.`);

  await mongoose.disconnect();
}

// Allow direct CLI execution: node src/scripts/seedNotifications.js
if (process.argv[1]?.endsWith('seedNotifications.js')) {
  seedNotifications().catch((err) => {
    console.error('Notification seeding failed:', err);
    process.exit(1);
  });
}