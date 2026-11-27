import bcrypt from 'bcryptjs';
import { connectDatabase } from './src/config/database.js';
import User from './src/models/User.js';

const PASSWORD = 'Password123!';

async function run() {
  await connectDatabase();
  const hash = await bcrypt.hash(PASSWORD, 10);

  // Reset demo.seed accounts (from scripts/seed.mjs)
  const demo = await User.updateMany(
    { email: { $regex: '^demo\\.seed\\.' } },
    { $set: { passwordHash: hash } },
  );
  console.log(`Reset ${demo.modifiedCount} demo.seed.* accounts to password "${PASSWORD}"`);

  // Reset seed.* accounts (from seedDevData)
  const seed = await User.updateMany(
    { email: { $regex: '^seed\\.' } },
    { $set: { passwordHash: hash } },
  );
  console.log(`Reset ${seed.modifiedCount} seed.* accounts to password "${PASSWORD}"`);

  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
