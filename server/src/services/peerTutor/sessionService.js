import { Pairing, TutorMessage, TutorProfile, TutorSession } from '../../models/peerTutor/index.js';
import { AppError } from '../../utils/AppError.js';
import { pushOneOffEvent } from '../calendarSyncService.js';
import { createNotification } from '../notificationService.js';
import { rewardSession } from './rewardService.js';
import { pageResult, userIdOf } from './validation.js';

const MAX_SESSION_HOURS = 4;

function partyOf(pairing, userId) {
  if (String(pairing.tutor) === userId) return 'tutor';
  if (String(pairing.tutee) === userId) return 'tutee';
  throw new AppError('Only the tutor and tutee of this pairing can do this.', 403);
}

const otherParty = (pairing, party) => (party === 'tutor' ? pairing.tutee : pairing.tutor);

export async function scheduleSession(pairing, user, { start, end }) {
  const party = partyOf(pairing, userIdOf(user));
  if (pairing.status !== 'approved') throw new AppError('Sessions can only be scheduled for approved pairings.', 409);
  const hours = (end - start) / 3_600_000;
  if (hours <= 0 || hours > MAX_SESSION_HOURS) throw new AppError(`A session must last between 0 and ${MAX_SESSION_HOURS} hours.`, 400);

  const session = await TutorSession.create({ pairing: pairing._id, start, end });
  await createNotification({
    recipient: otherParty(pairing, party),
    title: 'Peer tutoring session scheduled',
    message: `A tutoring session was scheduled for ${start.toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
    category: 'academic',
    link: '/peer-tutor/sessions',
  });
  // Calendar sync is best effort: a session must not fail because a calendar is unreachable.
  await Promise.allSettled([pairing.tutor, pairing.tutee].map((id) =>
    pushOneOffEvent(id, { summary: 'Peer tutoring session', start, end })));
  return session.toObject();
}

export async function listSessions(pairing, page) {
  const filter = { pairing: pairing._id };
  const [items, total] = await Promise.all([
    TutorSession.find(filter).select('start end tutorConfirmed tuteeConfirmed rating paidHours rewarded')
      .sort({ start: -1 }).skip(page.skip).limit(page.limit).lean(),
    TutorSession.countDocuments(filter),
  ]);
  return pageResult(items, total, page);
}

/**
 * A student confirms that the session took place (after it ended). The tutee may rate it.
 * When both have confirmed, the tutor is paid for the verified session.
 */
export async function confirmSession(sessionId, user, { rating } = {}) {
  const session = await TutorSession.findById(sessionId).lean();
  if (!session) throw new AppError('Session not found.', 404);
  const pairing = await Pairing.findById(session.pairing).lean();
  const party = partyOf(pairing, userIdOf(user));
  if (new Date(session.end) > new Date()) throw new AppError('A session can be confirmed only after it ends.', 409);
  if (rating !== undefined && party !== 'tutee') throw new AppError('Only the tutee can rate a session.', 403);

  const updated = await TutorSession.findByIdAndUpdate(
    sessionId,
    { $set: { [`${party}Confirmed`]: true, ...(rating !== undefined && { rating }) } },
    { new: true, projection: { tutorConfirmed: 1, tuteeConfirmed: 1, rating: 1, paidHours: 1, start: 1, end: 1 } },
  ).lean();

  if (rating !== undefined) await refreshTutorRating(pairing);
  const reward = updated.tutorConfirmed && updated.tuteeConfirmed ? await rewardSession(sessionId) : null;
  return { session: { ...updated, paidHours: reward?.hours ?? updated.paidHours }, reward };
}

/** Keeps TutorProfile.rating as the average session rating of the tutor in the course. */
async function refreshTutorRating(pairing) {
  const pairingIds = await Pairing.distinct('_id', { tutor: pairing.tutor, course: pairing.course });
  const [row] = await TutorSession.aggregate([
    { $match: { pairing: { $in: pairingIds }, rating: { $ne: null } } },
    { $group: { _id: null, rating: { $avg: '$rating' } } },
  ]);
  await TutorProfile.updateOne({ student: pairing.tutor, course: pairing.course }, { $set: { rating: row ? Math.round(row.rating * 10) / 10 : null } });
}

// Messaging per pairing. Advisors can read every thread (the UI shows this to students).
export async function listMessages(pairing, page) {
  const filter = { pairing: pairing._id };
  const [items, total] = await Promise.all([
    TutorMessage.find(filter).select('sender text createdAt').sort({ createdAt: -1 }).skip(page.skip).limit(page.limit)
      .populate('sender', 'fullName').lean(),
    TutorMessage.countDocuments(filter),
  ]);
  return pageResult(items.reverse(), total, page);
}

export async function sendMessage(pairing, user, text) {
  partyOf(pairing, userIdOf(user));
  if (!['approved', 'completed'].includes(pairing.status)) throw new AppError('Messaging opens once the pairing is approved.', 409);
  const message = await TutorMessage.create({ pairing: pairing._id, sender: userIdOf(user), text });
  return message.toObject();
}
