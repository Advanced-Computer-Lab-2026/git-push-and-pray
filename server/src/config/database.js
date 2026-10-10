import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { syncAllStudentSearchProfiles } from '../models/StudentProfile.js';

export async function connectDatabase() {
  if (env.mongoDnsServers.length > 0) {
    dns.setServers(env.mongoDnsServers);
  }
  await mongoose.connect(env.mongoUri, {
    dbName: 'test',
    serverSelectionTimeoutMS: 10000,
  });
  await syncAllStudentSearchProfiles();
  console.info('MongoDB connected.');
}
