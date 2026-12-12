import mongoose from 'mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import app from './app.js';
import { ensureIndexes, openDatabaseConnection, runStartupMigrations } from './config/database.js';
import { env } from './config/env.js';
import { checkAdvisingDeadlineReminders } from './services/advisingDeadlineReminderService.js';

let connected = false;
app.locals.databaseReady = () => connected && mongoose.connection.readyState === 1;

// The migrations are idempotent upgrades of legacy data and take minutes on Atlas, so they run in
// the background, and only once per MIGRATIONS_VERSION instead of on every (watch-mode) restart.
// Bump the version when runStartupMigrations changes; RUN_STARTUP_MIGRATIONS=always forces a run.
// Seed scripts still call connectDatabase(), which always runs them.
const MIGRATIONS_VERSION = 1;
const MIGRATIONS_MARKER = 'startup-migrations';

async function migrationsAlreadyDone() {
  if (process.env.RUN_STARTUP_MIGRATIONS === 'always') return false;
  const marker = await mongoose.connection.db.collection('app_meta').findOne({ _id: MIGRATIONS_MARKER });
  return marker?.version === MIGRATIONS_VERSION;
}

async function runMigrationsInBackground() {
  let retryMs = 1000;
  for (;;) {
    try {
      if (await ensureIndexes()) console.info('Database indexes updated.');
      if (await migrationsAlreadyDone()) return;
      console.info('Running startup data migrations in the background (first start only)…');
      await runStartupMigrations();
      await mongoose.connection.db.collection('app_meta').updateOne(
        { _id: MIGRATIONS_MARKER },
        { $set: { version: MIGRATIONS_VERSION, completedAt: new Date() } },
        { upsert: true },
      );
      console.info('Startup data migrations finished.');
      return;
    } catch (error) {
      console.warn(`Startup data migration failed (${error.code || error.name}). Retrying in ${retryMs / 1000}s.`);
      await delay(retryMs);
      retryMs = Math.min(retryMs * 2, 15000);
    }
  }
}

async function initialize() {
  let retryMs = 1000;
  while (!connected) {
    try {
      // After the initial connection the driver owns reconnection and pool recovery.
      await openDatabaseConnection();
      connected = true;
    } catch (error) {
      console.warn(`MongoDB connection failed (${error.code || error.name}). Retrying in ${retryMs / 1000}s.`);
      await delay(retryMs);
      retryMs = Math.min(retryMs * 2, 15000);
    }
  }
  console.info('Database ready for API requests.');
  void runMigrationsInBackground();
  const checkReminders = () => {
    checkAdvisingDeadlineReminders().catch(error => console.error('[Req 121] Reminder check failed:', error.name));
  };
  checkReminders();
  setInterval(checkReminders, 60 * 60 * 1000).unref();
}

app.listen(env.port, () => {
  console.info(`API listening on port ${env.port}`);
  void initialize();
});
