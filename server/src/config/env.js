import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const runningFile = process.argv[1] || '';
const isTestRun =
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  /\.test\.[cm]?js$/.test(runningFile);
const testDatabaseName = `guc_test_${path
  .basename(runningFile)
  .replace(/\.test\.[cm]?js$/, '')
  .replace(/[^a-zA-Z0-9_]/g, '_') || 'run'}`;

const nodeEnv = process.env.NODE_ENV || 'development';
if (!process.env.JWT_SECRET) {
  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set in production.');
  }
  if (!isTestRun) {
    console.warn('[env] JWT_SECRET is not set; using an insecure development secret. Set it in server/.env.');
  }
}

export const env = Object.freeze({
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/guc_schedule_management',
  mongoDbName: process.env.MONGODB_DB_NAME || (isTestRun ? testDatabaseName : 'test'),
  isTestRun,
  mongoDnsServers: (process.env.MONGODB_DNS_SERVERS || '')
    .split(',')
    .map((server) => server.trim())
    .filter(Boolean),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  nodeEnv,
  jwtSecret: process.env.JWT_SECRET || 'insecure-development-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  calendarTokenEncryptionKey: process.env.CALENDAR_TOKEN_ENCRYPTION_KEY || '',
  googleCalendar: Object.freeze({
    clientId: process.env.GOOGLE_CALENDAR_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_CALENDAR_REDIRECT_URI || '',
  }),
  // Feature 2 chatbot: a local Ollama server, no API key.
  ollama: Object.freeze({
    enabled: process.env.OLLAMA_ENABLED !== 'false',
    baseUrl: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    model: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
    timeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS || 45000),
  }),
  chat: Object.freeze({
    rateLimitPerMinute: Number(process.env.CHAT_RATE_LIMIT_PER_MIN || 10),
  }),
  smtp: Object.freeze({
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || '',
  }),
});
