import Wallet from '../../models/Wallet.js';
import WalletTransaction from '../../models/WalletTransaction.js';
import { Pairing, TutorReward, TutorSession } from '../../models/peerTutor/index.js';
import { createNotification } from '../notificationService.js';
import { getPolicy } from './eligibilityService.js';

const HOUR_MS = 3_600_000;
const round2 = (value) => Math.round(value * 100) / 100;

/** Start of the GUC teaching week (Saturday 00:00 UTC) containing `date`. */
export function weekStart(date) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 1) % 7));
  return start;
}

/** Pure reward math, shared by the service and the tests. */
export function computeHourlyPayout({ hours, usedHoursThisWeek, weeklyHoursCap, hourlyReward, termSpent, termBudget }) {
  let payableHours = Math.max(0, Math.min(hours, weeklyHoursCap - usedHoursThisWeek));
  let reason = payableHours < hours ? 'weekly hours cap reached' : null;
  const budgetLeft = Math.max(0, termBudget - termSpent);
  if (payableHours * hourlyReward > budgetLeft) {
    payableHours = hourlyReward > 0 ? budgetLeft / hourlyReward : payableHours;
    reason = 'term budget reached';
  }
  return { payableHours: round2(payableHours), amount: round2(payableHours * hourlyReward), reason };
}

async function termSpent(term) {
  const [row] = await TutorReward.aggregate([
    { $match: { term, status: { $in: ['paid', 'issued'] } } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return row?.total || 0;
}

async function creditWallet(tutorId, amount, rewardId) {
  const wallet = await Wallet.findOneAndUpdate(
    { student: tutorId },
    { $inc: { balance: amount }, $setOnInsert: { currency: 'EGP' } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  await WalletTransaction.create({
    wallet: wallet._id,
    student: tutorId,
    type: 'tutor_reward_credit',
    amount,
    relatedRequest: `peer-tutor-reward:${rewardId}`,
    resultingBalance: round2(wallet.balance),
  });
}

async function issueReward({ pairing, session = null, kind, hours, amount, reason, term }) {
  const status = amount <= 0 ? 'rejected' : pairing.rewardType === 'wallet' ? 'paid' : 'issued';
  const reward = await TutorReward.create({
    pairing: pairing._id, tutor: pairing.tutor, session, kind, type: pairing.rewardType, hours, amount, status, term, reason,
  });
  if (status === 'paid') await creditWallet(pairing.tutor, amount, reward._id);
  if (status !== 'rejected') {
    await createNotification({
      recipient: pairing.tutor,
      title: 'Peer tutor reward',
      message: pairing.rewardType === 'wallet'
        ? `${amount} EGP was added to your wallet for peer tutoring.`
        : `You earned an extra-hours voucher worth ${amount} EGP for peer tutoring.`,
      category: 'academic',
      link: '/peer-tutor/sessions',
    });
  }
  return reward.toObject();
}

/**
 * Pays a verified session once: both students confirmed and the session has ended.
 * The session is claimed atomically so a double confirmation cannot pay twice.
 */
export async function rewardSession(sessionId) {
  const session = await TutorSession.findOneAndUpdate(
    { _id: sessionId, rewarded: false, tutorConfirmed: true, tuteeConfirmed: true, end: { $lte: new Date() } },
    { $set: { rewarded: true } },
    { new: true },
  ).lean();
  if (!session) return null;

  const [policy, pairing] = await Promise.all([getPolicy(), Pairing.findById(session.pairing).lean()]);
  const from = weekStart(session.start);
  const to = new Date(from.getTime() + 7 * 24 * HOUR_MS);
  const [[used], spent] = await Promise.all([
    TutorSession.aggregate([
      { $match: { pairing: pairing._id, rewarded: true, _id: { $ne: session._id }, start: { $gte: from, $lt: to } } },
      { $group: { _id: null, hours: { $sum: '$paidHours' } } },
    ]),
    termSpent(policy.termLabel),
  ]);

  const payout = computeHourlyPayout({
    hours: (new Date(session.end) - new Date(session.start)) / HOUR_MS,
    usedHoursThisWeek: used?.hours || 0,
    weeklyHoursCap: policy.weeklyHoursCap,
    hourlyReward: policy.hourlyReward,
    termSpent: spent,
    termBudget: policy.termBudget,
  });
  await TutorSession.updateOne({ _id: session._id }, { $set: { paidHours: payout.payableHours } });
  return issueReward({
    pairing, session: session._id, kind: 'hourly', hours: payout.payableHours, amount: payout.amount, reason: payout.reason, term: policy.termLabel,
  });
}

/** One improvement bonus per pairing, when the post-test beats the pre-test. */
export async function rewardImprovement(pairingId, preScore, postScore) {
  if (!(postScore > preScore)) return null;
  const pairing = await Pairing.findOneAndUpdate(
    { _id: pairingId, bonusPaid: false, status: { $in: ['approved', 'completed'] } },
    { $set: { bonusPaid: true } },
    { new: true },
  ).lean();
  if (!pairing) return null;

  const policy = await getPolicy();
  const budgetLeft = Math.max(0, policy.termBudget - (await termSpent(policy.termLabel)));
  const amount = Math.min(policy.improvementBonus, budgetLeft);
  return issueReward({
    pairing, kind: 'improvementBonus', hours: 0, amount, term: policy.termLabel,
    reason: amount < policy.improvementBonus ? 'term budget reached' : null,
  });
}

/** Admin results: hours and money paid this term, and average tutee improvement. */
export async function programResults() {
  const policy = await getPolicy();
  const [[paid], [improvement]] = await Promise.all([
    TutorReward.aggregate([
      { $match: { term: policy.termLabel, status: { $in: ['paid', 'issued'] } } },
      { $group: { _id: null, hours: { $sum: '$hours' }, amount: { $sum: '$amount' }, rewards: { $sum: 1 } } },
    ]),
    Pairing.aggregate([
      { $lookup: { from: 'attempts', localField: '_id', foreignField: 'pairing', as: 'a', pipeline: [{ $project: { kind: 1, score: 1 } }] } },
      {
        $project: {
          pre: { $first: { $filter: { input: '$a', cond: { $eq: ['$$this.kind', 'pre'] } } } },
          post: { $first: { $filter: { input: '$a', cond: { $eq: ['$$this.kind', 'post'] } } } },
        },
      },
      { $match: { 'pre.score': { $ne: null }, 'post.score': { $ne: null } } },
      { $group: { _id: null, average: { $avg: { $subtract: ['$post.score', '$pre.score'] } }, pairings: { $sum: 1 } } },
    ]),
  ]);
  return {
    term: policy.termLabel,
    termBudget: policy.termBudget,
    hoursPaid: round2(paid?.hours || 0),
    amountPaid: round2(paid?.amount || 0),
    rewards: paid?.rewards || 0,
    averageImprovement: improvement ? round2(improvement.average) : null,
    measuredPairings: improvement?.pairings || 0,
  };
}
