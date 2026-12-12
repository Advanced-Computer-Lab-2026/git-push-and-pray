import mongoose from 'mongoose';
import { ROLES } from '../../constants/roles.js';
import Course from '../../models/Course.js';
import StudentProfile from '../../models/StudentProfile.js';
import StudentSchedule from '../../models/StudentSchedule.js';
import User from '../../models/User.js';
import {
  ACTIVE_PAIRING_STATUSES,
  AnalysisReport,
  Attempt,
  CourseAssistant,
  Pairing,
  PracticeTest,
  TutorProfile,
} from '../../models/peerTutor/index.js';
import { AppError } from '../../utils/AppError.js';
import { escapeRegex } from '../../utils/validation.js';
import { createNotification, createNotifications } from '../notificationService.js';
import { mutualFreeSlots, scheduleToIntervals } from './freeTime.js';
import { pageResult, userIdOf } from './validation.js';

const oid = (id) => new mongoose.Types.ObjectId(String(id));
// Any student role is scoped to its own pairings (never the unrestricted staff scope).
const isStudent = (user) => user.role === ROLES.ADVISING_STUDENT || user.role === ROLES.NORMAL_STUDENT;

/** Courses filtered by code or name; only courses with approved tutors unless all=true ("find a tutor"). */
export async function searchTutorCourses(search, page, { all = false } = {}) {
  const match = all ? {} : { _id: { $in: await TutorProfile.distinct('course', { status: 'approved' }) } };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    match.$or = [{ code: pattern }, { name: pattern }];
  }
  const [items, total] = await Promise.all([
    Course.find(match).select('code name').sort({ code: 1 }).skip(page.skip).limit(page.limit).lean(),
    Course.countDocuments(match),
  ]);
  return pageResult(items, total, page);
}

export async function listCourseTutors(courseId, viewerId, page) {
  const blocked = await CourseAssistant.distinct('student', { course: courseId });
  const match = { course: oid(courseId), status: 'approved', student: { $nin: [oid(viewerId), ...blocked] } };
  const [result] = await TutorProfile.aggregate([
    { $match: match },
    { $sort: { rating: -1, createdAt: 1 } },
    {
      $facet: {
        items: [
          { $skip: page.skip },
          { $limit: page.limit },
          { $lookup: { from: 'users', localField: 'student', foreignField: '_id', as: 'tutor', pipeline: [{ $project: { fullName: 1 } }] } },
          { $unwind: '$tutor' },
          { $project: { tutor: 1, rating: 1, course: 1 } },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  return pageResult(result.items, result.total[0]?.count || 0, page);
}

/** Tutee asks for a tutor. Enforces the grader/lab-assistant block and duplicate guard. */
export async function requestPairing(tuteeId, tutorId, courseId) {
  if (String(tuteeId) === String(tutorId)) throw new AppError('You cannot tutor yourself.', 400);

  const [tutorProfile, assistant, duplicate, tuteeProfile] = await Promise.all([
    TutorProfile.exists({ student: tutorId, course: courseId, status: 'approved' }),
    CourseAssistant.exists({ student: tutorId, course: courseId }),
    Pairing.exists({ tutor: tutorId, tutee: tuteeId, course: courseId, status: { $in: ACTIVE_PAIRING_STATUSES } }),
    StudentProfile.findOne({ user: tuteeId }).select('advisor').lean(),
  ]);
  if (!tutorProfile) throw new AppError('This student is not an approved tutor for the course.', 422);
  if (assistant) throw new AppError('This tutor is a grader or lab assistant in the course and cannot tutor in it.', 422);
  if (duplicate) throw new AppError('You already have an open pairing with this tutor for this course.', 409);

  try {
    const pairing = await Pairing.create({ tutor: tutorId, tutee: tuteeId, course: courseId, advisor: tuteeProfile?.advisor || null });
    if (pairing.advisor) {
      await createNotification({
        recipient: pairing.advisor,
        title: 'Peer tutor pairing request',
        message: 'A student requested a peer tutor. Review it in the pairing monitor.',
        category: 'advising',
        link: '/peer-tutor/advisor/pairings',
      });
    }
    return pairing.toObject();
  } catch (error) {
    if (error.code === 11000) throw new AppError('You already have an open pairing with this tutor for this course.', 409);
    throw error;
  }
}

/** Which pairings a user may see: students only their own, advisors theirs or unassigned. */
export function pairingScope(user) {
  const me = oid(userIdOf(user));
  if (isStudent(user)) return { $or: [{ tutor: me }, { tutee: me }] };
  if (user.role === ROLES.ADVISOR) return { advisor: { $in: [me, null] } };
  if (user.role === ROLES.ADMINISTRATOR) return {};
  return { _id: null }; // Unknown roles see nothing.
}

export async function getPairingForUser(pairingId, user) {
  const pairing = await Pairing.findOne({ _id: pairingId, ...pairingScope(user) }).lean();
  if (!pairing) throw new AppError('Pairing not found.', 404);
  return pairing;
}

/** Extra-hours vouchers only make sense for advising students; normal students are paid to their wallet. */
async function assertRewardFitsTutors(rewardType, tutorIds) {
  if (rewardType !== 'extraHoursVoucher' || tutorIds.length === 0) return;
  if (await User.exists({ _id: { $in: tutorIds }, role: ROLES.NORMAL_STUDENT })) {
    throw new AppError('Extra-hours vouchers are only for advising students. Choose the wallet reward for a normal-student tutor.', 422);
  }
}

export async function decidePairings(ids, { decision, rewardType }, advisor) {
  const advisorId = userIdOf(advisor);
  const pending = await Pairing.find({ _id: { $in: ids }, status: 'pending', ...pairingScope(advisor) })
    .select('tutor tutee')
    .lean();
  if (pending.length === 0) return { updated: 0 };
  if (decision === 'approved') await assertRewardFitsTutors(rewardType, pending.map((p) => p.tutor));

  const set = { status: decision, advisor: advisorId, ...(rewardType && { rewardType }) };
  await Pairing.updateMany({ _id: { $in: pending.map((p) => p._id) }, status: 'pending' }, { $set: set });
  await createNotifications(pending.flatMap((p) => [p.tutor, p.tutee]), {
    title: `Peer tutor pairing ${decision}`,
    message: `Your peer tutor pairing was ${decision} by the advisor.`,
    category: 'academic',
    link: '/peer-tutor/sessions',
  });
  return { updated: pending.length };
}

export async function setRewardType(pairingId, rewardType, advisor) {
  const current = await Pairing.findOne({ _id: pairingId, ...pairingScope(advisor) }).select('tutor').lean();
  if (!current) throw new AppError('Pairing not found.', 404);
  await assertRewardFitsTutors(rewardType, [current.tutor]);
  const pairing = await Pairing.findOneAndUpdate(
    { _id: pairingId, ...pairingScope(advisor) },
    { $set: { rewardType } },
    { new: true, projection: { rewardType: 1 } },
  ).lean();
  if (!pairing) throw new AppError('Pairing not found.', 404);
  return pairing;
}

/**
 * Lists pairings in one aggregation (names, course, hours, pre/post scores).
 * Students never receive scores: tutors must not see their tutee's grades.
 */
export async function listPairings(user, { status }, page) {
  const match = { ...pairingScope(user), ...(status && { status }) };
  const includeScores = !isStudent(user);
  const person = (field) => ({
    $lookup: { from: 'users', localField: field, foreignField: '_id', as: field, pipeline: [{ $project: { fullName: 1 } }] },
  });
  const scoreStages = includeScores
    ? [
        {
          $lookup: {
            from: 'attempts', localField: '_id', foreignField: 'pairing', as: 'attempts',
            pipeline: [{ $project: { kind: 1, score: 1 } }],
          },
        },
        {
          $addFields: {
            preScore: { $first: { $filter: { input: '$attempts', cond: { $eq: ['$$this.kind', 'pre'] } } } },
            postScore: { $first: { $filter: { input: '$attempts', cond: { $eq: ['$$this.kind', 'post'] } } } },
          },
        },
        { $addFields: { preScore: '$preScore.score', postScore: '$postScore.score' } },
      ]
    : [];

  const [result] = await Pairing.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [
          { $skip: page.skip },
          { $limit: page.limit },
          person('tutor'),
          person('tutee'),
          { $lookup: { from: 'courses', localField: 'course', foreignField: '_id', as: 'course', pipeline: [{ $project: { code: 1, name: 1 } }] } },
          {
            $lookup: {
              from: 'tutorsessions', localField: '_id', foreignField: 'pairing', as: 'sessions',
              pipeline: [{ $project: { paidHours: 1, tutorConfirmed: 1, tuteeConfirmed: 1 } }],
            },
          },
          { $unwind: '$tutor' },
          { $unwind: '$tutee' },
          { $unwind: '$course' },
          {
            $addFields: {
              sessionCount: { $size: '$sessions' },
              confirmedSessions: {
                $size: { $filter: { input: '$sessions', cond: { $and: ['$$this.tutorConfirmed', '$$this.tuteeConfirmed'] } } },
              },
              paidHours: { $sum: '$sessions.paidHours' },
            },
          },
          ...scoreStages,
          { $project: { sessions: 0, attempts: 0 } },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  return pageResult(result.items, result.total[0]?.count || 0, page);
}

/** Tutor view of the tutee's needs: weak topics from the latest pre-test report, no grades. */
export async function weakTopicsForPairing(pairing) {
  if (!['approved', 'completed'].includes(pairing.status)) return [];
  const tests = await PracticeTest.distinct('_id', { course: pairing.course });
  const attempt = await Attempt.findOne({ student: pairing.tutee, test: { $in: tests }, kind: 'pre', $or: [{ pairing: pairing._id }, { pairing: null }] })
    .sort({ createdAt: -1 })
    .select('_id')
    .lean();
  if (!attempt) return [];
  const report = await AnalysisReport.findOne({ attempt: attempt._id }).select('weakTopics').lean();
  return report?.weakTopics || [];
}

/** Suggests weekly times when both students are free, from their processed schedules. */
export async function suggestTimes(pairing) {
  const schedules = await StudentSchedule.find({ student: { $in: [pairing.tutor, pairing.tutee] }, status: 'Processed' })
    .sort({ updatedAt: -1 })
    .select('student courses.slots')
    .lean();
  const latest = (studentId) => schedules.find((schedule) => String(schedule.student) === String(studentId));
  return mutualFreeSlots(scheduleToIntervals(latest(pairing.tutor)), scheduleToIntervals(latest(pairing.tutee)));
}
