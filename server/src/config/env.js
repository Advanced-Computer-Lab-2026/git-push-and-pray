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
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'git-push-and-pray-secret-key-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
});
