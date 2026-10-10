import mongoose from 'mongoose';
import { env } from './env.js';
import { syncAllStudentSearchProfiles } from '../models/StudentProfile.js';

export async function connectDatabase() {
  if (!env.mongoUri) { console.warn('MONGODB_URI is not set; API is running without a database connection.'); return; }
  await mongoose.connect(env.mongoUri, { dbName: 'test' });
  await syncAllStudentSearchProfiles();
  console.info('MongoDB connected.');
}
