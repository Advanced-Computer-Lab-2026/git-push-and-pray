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
  smtp: Object.freeze({
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === 'true'
      : Number(process.env.SMTP_PORT || 465) === 465,
    user: (process.env.SMTP_USER || '').trim(),
    password: process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '',
    from: (process.env.SMTP_FROM || process.env.MAIL_FROM_NAME || 'GUC Advising System').trim(),
  }),
  otpRecipientEmails: Object.freeze(
    (
      process.env.OTP_RECIPIENT_EMAILS ||
      [
        'omar.hamedaly@student.guc.edu.eg',
        'ziad.eid@student.guc.edu.eg',
        'rana.moharam@student.guc.edu.eg',
        'jana.abdelaleem@student.guc.edu.eg',
        'haya.abdelrazek@student.guc.edu.eg',
        'ahmed.mounirmohamed@student.guc.edu.eg',
        'nada.elbeheiry@student.guc.edu.eg',
        'adham.abdelkareem@student.guc.edu.eg',
        'hadwa.hassan@guc.edu.eg',
      ].join(',')
    )
      .split(',')
      .map((addr) => addr.trim().toLowerCase())
      .filter(Boolean),
  ),
});
