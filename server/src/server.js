import app from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { checkAdvisingDeadlineReminders } from './services/advisingDeadlineReminderService.js';

const REMINDER_CHECK_INTERVAL_MS = 60 * 60 * 1000;

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    if (error.code === 'ECONNREFUSED' && error.message.includes('querySrv')) {
      console.error(
        'The DNS resolver refused the MongoDB SRV lookup. Set MONGODB_DNS_SERVERS to reachable DNS server IPs and restart.',
      );
    }
    process.exitCode = 1;
    return;
  }

  const checkReminders = () => {
    checkAdvisingDeadlineReminders().catch((error) => {
      console.error('[Req 121] Scheduled advising reminder check failed:', error);
    });
  };
  checkReminders();
  const reminderInterval = setInterval(checkReminders, REMINDER_CHECK_INTERVAL_MS);
  reminderInterval.unref();

  app.listen(env.port, () => {
    console.info(`API listening on port ${env.port}`);
  });
}

startServer();