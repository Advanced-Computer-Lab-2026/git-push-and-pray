import 'dotenv/config';

// Freeze configuration object to prevent runtime mutations
export const env = Object.freeze({
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/guc_schedule_management',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'git-push-and-pray-secret-key-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
});
