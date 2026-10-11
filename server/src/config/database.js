import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { syncAllStudentSearchProfiles } from '../models/StudentProfile.js';
import User from '../models/User.js';
import { backfillWorkflowActions, refreshAllWorkflowStatuses } from '../services/workflowStatusService.js';
import { migrateLegacyStudentPreferences } from '../services/studentSchedulingPreferenceService.js';

// Idempotent data upgrades that run on every start.
async function runStartupMigrations() {
  // Req 11: advisor accounts saved before advisingStatus existed are active advisors.
  await User.updateMany(
    { role: 'advisor', advisingStatus: { $exists: false } },
    { $set: { advisingStatus: 'active' } },
  );
  // Req 6: statuses stored before they were calculated become workflow actions, then
  // every student's status is recalculated from its actions.
  await backfillWorkflowActions();
  await refreshAllWorkflowStatuses();
  // Reqs 57/58: preferences saved in the old per-student format move to the per-term format.
  await migrateLegacyStudentPreferences();
}

export async function connectDatabase() {
  if (env.mongoDnsServers.length > 0) {
    dns.setServers(env.mongoDnsServers);
  }
  await mongoose.connect(env.mongoUri, {
    dbName: env.mongoDbName,
    serverSelectionTimeoutMS: 10000,
  });
  try {
    await runStartupMigrations();
  } catch (error) {
    console.error('Startup data migration failed:', error.message);
  }
  await syncAllStudentSearchProfiles();
  console.info('MongoDB connected.');
}
