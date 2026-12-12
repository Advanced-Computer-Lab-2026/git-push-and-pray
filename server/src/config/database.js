import { createHash } from 'node:crypto';
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { syncAllStudentSearchProfiles } from '../models/StudentProfile.js';
import User from '../models/User.js';
import { backfillWorkflowActions, refreshAllWorkflowStatuses } from '../services/workflowStatusService.js';
import { migrateLegacyStudentPreferences } from '../services/studentSchedulingPreferenceService.js';

// Idempotent data upgrades that run on every start.
export async function runStartupMigrations() {
  // Req 11: advisor accounts saved before advisingStatus existed are active advisors.
  await User.updateMany(
    { role: 'advisor', advisingStatus: { $exists: false } },
    { $set: { advisingStatus: 'active' } },
  );
  // Req 6: statuses stored before they were calculated become workflow actions, then
  // every student's status is recalculated from its actions.
  await backfillWorkflowActions();
  await refreshAllWorkflowStatuses({ syncSearch: false });
  await syncAllStudentSearchProfiles();
  // Reqs 57/58: preferences saved in the old per-student format move to the per-term format.
  await migrateLegacyStudentPreferences();
}

export async function openDatabaseConnection() {
  if (env.mongoDnsServers.length > 0) {
    dns.setServers(env.mongoDnsServers);
  }
  await mongoose.connect(env.mongoUri, {
    dbName: env.mongoDbName,
    serverSelectionTimeoutMS: 8000,
    // Building indexes on every start sends ~140 commands to Atlas and stalls the first page
    // loads behind them; ensureIndexes() builds them only when the definitions change.
    autoIndex: env.isTestRun,
    // Keep warm connections, so the burst of requests a page load makes does not wait for TLS handshakes.
    minPoolSize: env.isTestRun ? 0 : 5,
    // Atlas SRV discovery still uses DNS; prefer IPv4 for the subsequent sockets.
    ...(env.mongoUri.startsWith('mongodb+srv:') && { family: 4 }),
  });
  console.info('MongoDB connected.');
}

// Builds every model's indexes when their definitions differ from the last build recorded in
// app_meta. Returns true when it built them.
export async function ensureIndexes({ force = false } = {}) {
  const models = mongoose.modelNames().map((name) => mongoose.model(name)).sort((a, b) => a.collection.name.localeCompare(b.collection.name));
  const definition = JSON.stringify(models.map((model) => [model.collection.name, model.schema.indexes()]));
  const fingerprint = createHash('sha1').update(definition).digest('hex');
  const meta = mongoose.connection.db.collection('app_meta');
  if (!force && (await meta.findOne({ _id: 'indexes' }))?.fingerprint === fingerprint) return false;

  const results = await Promise.allSettled(models.map((model) => model.createIndexes()));
  results.forEach((result, i) => {
    if (result.status === 'rejected') console.warn(`Index build failed for ${models[i].modelName}: ${result.reason?.message}`);
  });
  if (results.every((result) => result.status === 'fulfilled')) {
    await meta.updateOne({ _id: 'indexes' }, { $set: { fingerprint, builtAt: new Date() } }, { upsert: true });
  }
  return true;
}

// Existing seed and maintenance entry points expect a fully initialized database.
export async function connectDatabase() {
  await openDatabaseConnection();
  await ensureIndexes();
  await runStartupMigrations();
}
