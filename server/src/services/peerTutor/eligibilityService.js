import Course from '../../models/Course.js';
import StudentProfile from '../../models/StudentProfile.js';
import { CourseAssistant, TutorPolicy, TutorProfile } from '../../models/peerTutor/index.js';
import { AppError } from '../../utils/AppError.js';
import { loadCompletedResults } from '../../utils/transcript.js';
import { gradeToPoint } from '../academicProgress/gradeScale.js';
import { createNotification } from '../notificationService.js';
import { pageResult } from './validation.js';

const POLICY_FIELDS = ['minGPA', 'minCourseGrade', 'hourlyReward', 'improvementBonus', 'weeklyHoursCap', 'termBudget', 'termLabel'];

export async function getPolicy() {
  return TutorPolicy.findOneAndUpdate(
    { key: 'default' },
    { $setOnInsert: { key: 'default' } },
    { new: true, upsert: true, setDefaultsOnInsert: true, projection: { __v: 0 } },
  ).lean();
}

export async function updatePolicy(input) {
  const update = Object.fromEntries(POLICY_FIELDS.filter((field) => input[field] !== undefined).map((f) => [f, input[f]]));
  return TutorPolicy.findOneAndUpdate({ key: 'default' }, { $set: update }, {
    new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, projection: { __v: 0 },
  }).lean();
}

/**
 * Checks a student against the admin policy using existing transcript data.
 * GUC scale: lower is better, so values must be at or below the policy thresholds.
 */
export async function checkEligibility(studentId, courseId) {
  const [policy, profile, course, assistant, results] = await Promise.all([
    getPolicy(),
    StudentProfile.findOne({ user: studentId }).select('gpa').lean(),
    Course.findById(courseId).select('code name').lean(),
    CourseAssistant.exists({ student: studentId, course: courseId }),
    loadCompletedResults(studentId),
  ]);
  if (!course) throw new AppError('Course not found.', 404);

  const points = results
    .filter((result) => String(result.course._id) === String(courseId) && result.passed)
    .map((result) => gradeToPoint(result.grade))
    .filter((point) => point !== null);
  const gpa = profile?.gpa ?? null;
  const courseGradePoint = points.length ? Math.min(...points) : null;

  const reasons = [];
  if (gpa === null) reasons.push('No GPA on record.');
  else if (gpa > policy.minGPA) reasons.push(`GPA ${gpa} does not meet the required ${policy.minGPA} or better.`);
  if (courseGradePoint === null) reasons.push(`No passing grade in ${course.code}.`);
  else if (courseGradePoint > policy.minCourseGrade) {
    reasons.push(`Grade ${courseGradePoint} in ${course.code} does not meet the required ${policy.minCourseGrade} or better.`);
  }
  if (assistant) reasons.push(`You are a grader or lab assistant in ${course.code}.`);

  return { eligible: reasons.length === 0, reasons, gpa, courseGradePoint, course };
}

export async function applyAsTutor(studentId, courseId) {
  const check = await checkEligibility(studentId, courseId);
  if (!check.eligible) throw Object.assign(new AppError('You are not eligible to tutor this course.', 422), { data: check });

  const existing = await TutorProfile.findOne({ student: studentId, course: courseId }).select('status').lean();
  if (existing && existing.status !== 'rejected') throw new AppError('You already applied to tutor this course.', 409);

  return TutorProfile.findOneAndUpdate(
    { student: studentId, course: courseId },
    { $set: { status: 'pending', decidedBy: null, eligibility: { gpa: check.gpa, courseGradePoint: check.courseGradePoint } } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
}

const profileListPipeline = (match, { skip, limit }) => [
  { $match: match },
  { $sort: { createdAt: -1 } },
  {
    $facet: {
      items: [
        { $skip: skip },
        { $limit: limit },
        { $lookup: { from: 'users', localField: 'student', foreignField: '_id', as: 'student', pipeline: [{ $project: { fullName: 1 } }] } },
        { $lookup: { from: 'courses', localField: 'course', foreignField: '_id', as: 'course', pipeline: [{ $project: { code: 1, name: 1 } }] } },
        { $unwind: '$student' },
        { $unwind: '$course' },
        { $project: { student: 1, course: 1, status: 1, rating: 1, eligibility: 1, createdAt: 1 } },
      ],
      total: [{ $count: 'count' }],
    },
  },
];

async function listProfiles(match, page) {
  const [result] = await TutorProfile.aggregate(profileListPipeline(match, page));
  return pageResult(result.items, result.total[0]?.count || 0, page);
}

export const listTutorProfiles = ({ status, courseId }, page) =>
  listProfiles({ ...(status && { status }), ...(courseId && { course: courseId }) }, page);

export const listMyTutorProfiles = (studentId, page) => listProfiles({ student: studentId }, page);

/** Advisor batch approve/reject of tutor applications. */
export async function decideTutorProfiles(ids, decision, advisorId) {
  const pending = await TutorProfile.find({ _id: { $in: ids }, status: 'pending' }).select('student').lean();
  if (pending.length === 0) return { updated: 0 };

  await TutorProfile.updateMany(
    { _id: { $in: pending.map((profile) => profile._id) }, status: 'pending' },
    { $set: { status: decision, decidedBy: advisorId } },
  );
  await Promise.all(pending.map((profile) => createNotification({
    recipient: profile.student,
    title: `Tutor application ${decision}`,
    message: `Your peer tutor application was ${decision} by your advisor.`,
    category: 'academic',
    link: '/peer-tutor',
  })));
  return { updated: pending.length };
}
