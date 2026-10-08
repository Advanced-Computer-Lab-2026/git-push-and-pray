import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
  if (!env.mongoUri) {
    console.warn('MONGODB_URI is not set; API is running without a database connection.');
    return;
  }

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
      socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
      family: 4 // Force IPv4 to avoid some DNS resolution issues on Windows
    });
    console.info('MongoDB connected.');
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    throw error;
  }
}
