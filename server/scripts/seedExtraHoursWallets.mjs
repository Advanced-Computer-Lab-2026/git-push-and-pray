// Seeds wallet balances for the advising students used in Req 88/90/91 testing:
// - farida.nasser@student.guc.edu.eg (49-10010): EGP 6,000.00 (sufficient for her EGP 4,000 request)
// - jana.hesham@student.guc.edu.eg   (49-10014): EGP 5,000.00 (sufficient for her EGP 3,600 request)
// - hassan.mahmoud@student.guc.edu.eg (46-10007): EGP 1,200.00 (insufficient for his EGP 4,000 request -> tests no-split-payment rule & gateway checkout)
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Wallet from '../src/models/Wallet.js';
import WalletTransaction from '../src/models/WalletTransaction.js';

const TARGETS = [
  { email: 'farida.nasser@student.guc.edu.eg', balance: 6000 },
  { email: 'jana.hesham@student.guc.edu.eg', balance: 5000 },
  { email: 'hassan.mahmoud@student.guc.edu.eg', balance: 1200 },
];

async function main() {
  if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  for (const target of TARGETS) {
    const user = await User.findOne({ email: target.email }).lean();
    if (!user) continue;

    const wallet = await Wallet.findOneAndUpdate(
      { student: user._id },
      { $set: { balance: target.balance, currency: 'EGP' } },
      { upsert: true, new: true },
    );

    const hasSeedCredit = await WalletTransaction.exists({
      wallet: wallet._id,
      relatedRequest: 'REQ91-SEED-TOPUP',
    });

    if (!hasSeedCredit) {
      await WalletTransaction.create({
        wallet: wallet._id,
        student: user._id,
        type: 'refund_credit',
        amount: target.balance,
        currency: 'EGP',
        relatedRequest: 'REQ91-SEED-TOPUP',
        resultingBalance: target.balance,
      });
    }

    console.log(`${target.email} -> Wallet balance EGP ${wallet.balance}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
