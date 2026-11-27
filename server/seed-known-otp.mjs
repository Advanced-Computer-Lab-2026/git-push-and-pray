import bcrypt from 'bcryptjs';
import { connectDatabase } from './src/config/database.js';
import OtpToken from './src/models/OtpToken.js';

const EMAIL = 'demo.seed.student1@student.guc.edu.eg';
const OTP = '123456';

async function run() {
  await connectDatabase();
  await OtpToken.deleteMany({ email: EMAIL });
  const hash = await bcrypt.hash(OTP, 10);
  await OtpToken.create({
    email: EMAIL,
    otpHash: hash,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    attempts: 0,
    verified: false,
  });
  console.log(`Seeded OTP for ${EMAIL}: ${OTP}`);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
