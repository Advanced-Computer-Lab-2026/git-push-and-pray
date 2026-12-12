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
    // Atlas SRV discovery still uses DNS; prefer IPv4 for the subsequent sockets.
    ...(env.mongoUri.startsWith('mongodb+srv:') && { family: 4 }),
  });
  console.info('MongoDB connected.');
}

// Existing seed and maintenance entry points expect a fully initialized database.
export async function connectDatabase() {
  await openDatabaseConnection();
  await runStartupMigrations();
}
