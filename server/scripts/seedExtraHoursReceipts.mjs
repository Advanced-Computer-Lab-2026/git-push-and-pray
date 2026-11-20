// Seeds one Paid extra-hours request (with a paid ExtraHoursPayment record) and ensures the existing
// Deferred to Next Installment request has a matching ExtraHoursDeferredCharge record, so Req 94
// (view & download a payment receipt or deferred-payment confirmation) can be tested immediately.
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import ExtraHoursDeferredCharge from '../src/models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../src/models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const TAG = 'SEED: req94 paid receipt test request';

async function main() {
  if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  await ExtraHoursRequest.deleteMany({ advisorNote: TAG });
  await ExtraHoursPayment.deleteMany({ transactionReference: 'WLT-RCPT-SEED94' });
  await ExtraHoursDeferredCharge.deleteMany({ deferredChargeReference: 'DEF-CONF-SEED94' });

  const user = await User.findOne({ email: 'farida.nasser@student.guc.edu.eg' }).lean();
  if (!user) {
    console.log('farida.nasser@student.guc.edu.eg not found.');
    return;
  }

  const [profile, coordinator, term, course] = await Promise.all([
    StudentProfile.findOne({ user: user._id }).lean(),
    User.findOne({ role: 'coordinator', accountStatus: 'active' }).lean(),
    AcademicTerm.findOne({}).sort({ status: 1, updatedAt: -1 }).lean(),
    Course.findOne({ code: 'MNGT 601' }).lean(),
  ]);

  if (!profile) return;

  // 1. Ensure Farida's existing Deferred to Next Installment request has an ExtraHoursDeferredCharge record
  const deferredReq = await ExtraHoursRequest.findOne({
    student: user._id,
    status: 'Deferred to Next Installment',
  }).lean();

  if (deferredReq) {
    await ExtraHoursDeferredCharge.findOneAndUpdate(
      { request: deferredReq._id },
      {
        $set: {
          student: user._id,
          studentProfile: profile._id,
          term: deferredReq.term || term?._id || null,
          installmentLabel: 'Next University Installment (Spring 2026/2027)',
          amountDue: deferredReq.totalCost,
          currency: 'EGP',
          status: 'outstanding',
          deferredChargeReference: 'DEF-CONF-SEED94',
          confirmedAt: new Date(Date.now() - 20 * 86400000),
        },
      },
      { upsert: true },
    );
    console.log('Linked deferred-payment confirmation DEF-CONF-SEED94 to Farida\'s deferred request.');
  }

  // 2. Create a Paid extra-hours request + paid ExtraHoursPayment record for Farida so both Paid Receipt
  //    and Deferred-Payment Confirmation can be viewed and downloaded immediately.
  const paidReq = await ExtraHoursRequest.create({
    student: user._id,
    studentProfile: profile._id,
    advisor: profile.advisor,
    term: term?._id ?? null,
    courses: [
      {
        course: course?._id ?? null,
        code: course?.code || 'MNGT 601',
        name: course?.name || 'Introduction to Management',
        creditHours: 2,
        isRepeated: false,
        pricePerHour: 800,
        subtotal: 1600,
      },
    ],
    totalHours: 2,
    totalCost: 1600,
    currency: 'EGP',
    standardAllowance: 30,
    graduatingWithinYear: true,
    advisorNote: TAG,
    coordinatorDecision: 'approved',
    coordinatorNote: 'Approved and settled via student wallet.',
    decidedBy: coordinator?._id ?? null,
    decidedAt: new Date(Date.now() - 10 * 86400000),
    status: 'Paid',
    settlementOption: 'pay_now',
    settlementStatus: 'paid',
  });

  await ExtraHoursPayment.create({
    request: paidReq._id,
    student: user._id,
    studentProfile: profile._id,
    method: 'wallet',
    amount: 1600,
    currency: 'EGP',
    status: 'paid',
    transactionReference: 'WLT-RCPT-SEED94',
    cardLast4: null,
    paidAt: new Date(Date.now() - 9 * 86400000),
  });

  console.log('Seeded Paid request + receipt WLT-RCPT-SEED94 for farida.nasser@student.guc.edu.eg.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
