// Seeds failed and cancelled third-party gateway payment attempts on the approved extra-hours requests
// so Req 93 (retry a failed or cancelled third-party gateway payment) can be tested immediately.
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import ExtraHoursPayment from '../src/models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import User from '../src/models/User.js';

const TARGETS = [
  {
    email: 'farida.nasser@student.guc.edu.eg',
    attempts: [
      { status: 'failed', reference: 'GTW-FAIL-SEED01', cardLast4: '1111' },
      { status: 'cancelled', reference: 'GTW-CAN-SEED02', cardLast4: null },
    ],
  },
  {
    email: 'hassan.mahmoud@student.guc.edu.eg',
    attempts: [{ status: 'failed', reference: 'GTW-FAIL-SEED03', cardLast4: '9999' }],
  },
  {
    email: 'jana.hesham@student.guc.edu.eg',
    attempts: [{ status: 'cancelled', reference: 'GTW-CAN-SEED04', cardLast4: '4242' }],
  },
];

async function main() {
  if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  await ExtraHoursPayment.deleteMany({
    transactionReference: /^GTW-(FAIL|CAN)-SEED/,
  });

  for (const target of TARGETS) {
    const user = await User.findOne({ email: target.email }).lean();
    if (!user) continue;

    const req = await ExtraHoursRequest.findOne({
      student: user._id,
      coordinatorDecision: 'approved',
      status: 'Awaiting Payment Choice',
    }).lean();
    if (!req) continue;

    for (const att of target.attempts) {
      await ExtraHoursPayment.create({
        request: req._id,
        student: user._id,
        studentProfile: req.studentProfile,
        method: 'gateway',
        amount: req.totalCost,
        currency: req.currency || 'EGP',
        status: att.status,
        transactionReference: att.reference,
        cardLast4: att.cardLast4,
        paidAt: new Date(Date.now() - 3600000),
      });
    }
    console.log(
      `${target.email} -> seeded ${target.attempts.map((a) => `${a.status} (${a.reference})`).join(', ')}`,
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
