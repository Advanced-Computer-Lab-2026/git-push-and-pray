import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
  if (!env.mongoUri) { console.warn('MONGODB_URI is not set; API is running without a database connection.'); return; }
  await mongoose.connect(env.mongoUri, { dbName: 'test' });
  console.info('MongoDB connected.');
}
