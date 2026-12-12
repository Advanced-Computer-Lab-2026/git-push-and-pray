import PDFDocument from 'pdfkit';
import { SEMESTER_MIN_WEEKS, SIGNUP_STATUS } from '../constants/opportunity.js';
import Opportunity from '../models/Opportunity.js';
import OpportunitySignup from '../models/OpportunitySignup.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/validation.js';
import { sendMail } from './mailService.js';
import { createNotifications } from './notificationService.js';
import { pageResult } from './peerTutor/validation.js';

const DAY_MS = 86_400_000;
const STUDENT_PAGE = '/opportunities';

// ---- Dates and duration ----

const startOfDay = (date) => new Date(new Date(date).setUTCHours(0, 0, 0, 0));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** "Whole semester (16 weeks)", "2 weeks" or "5 days"; both dates are included. */
export function durationLabel(startDate, endDate) {
  const days = Math.round((new Date(endDate) - new Date(startDate)) / DAY_MS) + 1;
  if (days < 7) return plural(days, 'day');
  const weeks = Math.round(days / 7);
  return weeks >= SEMESTER_MIN_WEEKS ? `Whole semester (${weeks} weeks)` : plural(weeks, 'week');
}

const hasStarted = (opportunity, now = new Date()) => new Date(opportunity.startDate) <= now;
/** The last day counts, so an opportunity ends when that day is over. */
const hasEnded = (opportunity, now = new Date()) => now - new Date(opportunity.endDate) >= DAY_MS;

/** An opportunity as the API returns it, with the values the pages would otherwise recalculate. */
function present(opportunity) {
  const { placesTaken, places } = opportunity;
  return {
    ...opportunity,
    type: opportunity.type || 'paid',
    durationLabel: durationLabel(opportunity.startDate, opportunity.endDate),
    hasStarted: hasStarted(opportunity),
    hasEnded: hasEnded(opportunity),
    placesLeft: places === null ? null : Math.max(0, places - placesTaken),
  };
}

async function listOpportunities(match, { search, category, type }, page, sort) {
  const filter = { ...match, ...(category && { category }) };
  // Records saved before the type field existed are paid work.
  if (type === 'volunteer') filter.type = 'volunteer';
  else if (type === 'paid') filter.type = { $ne: 'volunteer' };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: pattern }, { department: pattern }, { description: pattern }];
  }
  const [items, total] = await Promise.all([
    Opportunity.find(filter).sort(sort).skip(page.skip).limit(page.limit).lean(),
    Opportunity.countDocuments(filter),
  ]);
  return pageResult(items.map(present), total, page);
}

// ---- Students ----

/** Opportunities a student can still join: open and not started, soonest first. */
export async function listOpenOpportunities(studentId, filters, page) {
  const result = await listOpportunities(
    { status: 'open', startDate: { $gt: new Date() } }, filters, page, { startDate: 1, _id: 1 },
  );
  const joined = await OpportunitySignup.distinct('opportunity', {
    student: studentId,
    status: SIGNUP_STATUS.ACTIVE,
    opportunity: { $in: result.items.map((item) => item._id) },
  });
  const joinedIds = new Set(joined.map(String));
  return { ...result, items: result.items.map((item) => ({ ...item, signedUp: joinedIds.has(String(item._id)) })) };
}

export async function listMySignups(studentId, page) {
  const filter = { student: studentId };
  const [items, total] = await Promise.all([
    OpportunitySignup.find(filter).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).populate('opportunity').lean(),
    OpportunitySignup.countDocuments(filter),
  ]);
  return pageResult(items.map((item) => ({ ...item, opportunity: present(item.opportunity) })), total, page);
}

const releasePlace = (opportunityId) =>
  Opportunity.updateOne({ _id: opportunityId, placesTaken: { $gt: 0 } }, { $inc: { placesTaken: -1 } });

/** Explains why a place could not be taken. */
async function signUpError(opportunityId) {
  const opportunity = await Opportunity.findById(opportunityId).lean();
  if (!opportunity) return new AppError('Opportunity not found.', 404);
  if (hasStarted(opportunity)) {
    return new AppError('This opportunity has already started. Sign-ups close on the start date so everyone completes the full duration.', 409);
  }
  if (opportunity.status !== 'open') return new AppError('Sign-ups for this opportunity are closed.', 409);
  return new AppError('All places for this opportunity are taken.', 409);
}

/** Takes a place in one atomic step, so two students can never share the last one. */
export async function signUp(studentId, opportunityId) {
  const duplicate = () => new AppError('You are already signed up for this opportunity.', 409);
  if (await OpportunitySignup.exists({ opportunity: opportunityId, student: studentId, status: SIGNUP_STATUS.ACTIVE })) {
    throw duplicate();
  }
  const opportunity = await Opportunity.findOneAndUpdate(
    {
      _id: opportunityId,
      status: 'open',
      startDate: { $gt: new Date() },
      $or: [{ places: null }, { $expr: { $lt: ['$placesTaken', '$places'] } }],
    },
    { $inc: { placesTaken: 1 } },
    { new: true },
  ).lean();
  if (!opportunity) throw await signUpError(opportunityId);

  try {
    const signup = await OpportunitySignup.create({ opportunity: opportunityId, student: studentId });
    return { ...signup.toObject(), opportunity: present(opportunity) };
  } catch (error) {
    await releasePlace(opportunityId);
    if (error.code === 11000) throw duplicate();
    throw error;
  }
}

const formatDay = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function interviewMailBody(studentName, opportunity) {
  return [
    `Dear ${studentName || 'Student'},`,
    '',
    `Thank you for applying for "${opportunity.title}" with ${opportunity.department}.`,
    '',
    'Your application has been received. Before your place is confirmed, you need to attend a short interview with the department.',
    'The department will contact you with the interview date, time and location. Please check your GUC email and in-app mailbox regularly.',
    '',
    'Opportunity details:',
    `- Starts: ${formatDay(opportunity.startDate)}`,
    `- Ends: ${formatDay(opportunity.endDate)}`,
    ...(opportunity.commitment ? [`- Commitment: ${opportunity.commitment}`] : []),
    '',
    'If you no longer wish to take part, you can opt out from the Opportunities page at any time.',
    '',
    'GUC Advising System',
  ].join('\n');
}

/**
 * Tells the student their application needs an interview. Best effort: a mail failure is logged
 * and never undoes the sign-up. The idempotency key keeps one mail per sign-up.
 */
export async function sendInterviewMail(user, signup) {
  const opportunity = signup?.opportunity;
  if (!opportunity) return null;
  try {
    const student = user?.email
      ? user
      : await User.findById(user?._id || user?.id).select('email fullName role').lean();
    if (!student?.email) return null;
    return await sendMail({
      recipient: { user: student._id || student.id, email: student.email, fullName: student.fullName, role: student.role },
      subject: `Interview required: ${opportunity.title}`,
      body: interviewMailBody(student.fullName, opportunity),
      type: 'opportunity_interview',
      triggeredBy: { fullName: 'GUC Advising System' },
      idempotencyKey: `opportunity-interview:${signup._id}`,
      deliverExternally: true,
    });
  } catch (error) {
    console.error('[opportunities] Could not send the interview mail:', error.message);
    return null;
  }
}

/** Students may leave whenever they like; the place is freed and no certificate can be earned from this sign-up. */
export async function optOut(studentId, signupId) {
  const signup = await OpportunitySignup.findOneAndUpdate(
    { _id: signupId, student: studentId, status: SIGNUP_STATUS.ACTIVE },
    { $set: { status: SIGNUP_STATUS.OPTED_OUT, optedOutAt: new Date() } },
    { new: true },
  ).lean();
  if (!signup) {
    if (await OpportunitySignup.exists({ _id: signupId, student: studentId })) {
      throw new AppError('This sign-up is no longer active.', 409);
    }
    throw new AppError('Sign-up not found.', 404);
  }
  await releasePlace(signup.opportunity);
  return signup;
}

// ---- Certificate ----

const formatDate = (date) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Certificate details for the student's own sign-up. Only a confirmed completion has one. */
export async function getCertificate(student, signupId) {
  const signup = await OpportunitySignup.findOne({ _id: signupId, student: student._id }).populate('opportunity').lean();
  if (!signup) throw new AppError('Sign-up not found.', 404);
  if (signup.status === SIGNUP_STATUS.OPTED_OUT) {
    throw new AppError('You opted out of this opportunity, so it has no certificate.', 409);
  }
  if (signup.status !== SIGNUP_STATUS.COMPLETED) {
    throw new AppError('The certificate is available only after you complete the full duration.', 409);
  }
  const { opportunity } = signup;
  const profile = await StudentProfile.findOne({ user: student._id }).select('studentId').lean();
  return {
    certificateNumber: String(signup._id).toUpperCase(),
    studentName: student.fullName,
    studentId: profile?.studentId || null,
    title: opportunity.title,
    department: opportunity.department,
    period: `${formatDate(opportunity.startDate)} to ${formatDate(opportunity.endDate)}`,
    duration: durationLabel(opportunity.startDate, opportunity.endDate),
    volunteer: opportunity.type === 'volunteer',
    issuedOn: formatDate(signup.decidedAt),
  };
}

export function streamCertificatePdf(certificate, res) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="certificate-${certificate.certificateNumber}.pdf"`);

  const pdf = new PDFDocument({
    size: 'A4', layout: 'landscape', margin: 60, compress: false, info: { Title: 'Certificate of Completion' },
  });
  pdf.pipe(res);

  const { width, height } = pdf.page;
  pdf.rect(24, 24, width - 48, height - 48).lineWidth(2).stroke('#111418');
  pdf.rect(32, 32, width - 64, height - 64).lineWidth(0.75).stroke('#f2a93b');

  const line = (text, { size = 13, bold = false, color = '#3a4048', gap = 12 } = {}) => {
    pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color).text(text, { align: 'center' });
    pdf.y += gap;
  };
  pdf.y = 112;
  line('German University in Cairo', { size: 14, gap: 22 });
  line('Certificate of Completion', { size: 34, bold: true, color: '#111418', gap: 26 });
  line('This certifies that');
  line(certificate.studentName, { size: 25, bold: true, color: '#111418', gap: 4 });
  if (certificate.studentId) line(`Student ID ${certificate.studentId}`, { size: 11, gap: 18 });
  line(certificate.volunteer ? 'volunteered for the full duration of' : 'completed the full duration of');
  line(certificate.title, { size: 19, bold: true, color: '#111418', gap: 4 });
  line(certificate.department, { gap: 18 });
  line(`${certificate.period} - ${certificate.duration}`, { gap: 30 });
  line(`Issued on ${certificate.issuedOn}. Certificate no. ${certificate.certificateNumber}`, { size: 10, color: '#5a616b', gap: 0 });
  pdf.end();
}

// ---- Administrator ----

export const listAllOpportunities = (filters, page) =>
  listOpportunities({}, filters, page, { startDate: -1, _id: -1 });

function requireDateOrder({ startDate, endDate }) {
  if (endDate < startDate) throw new AppError('The end date must not be before the start date.', 400);
}

const withDays = (input) => ({ ...input, startDate: startOfDay(input.startDate), endDate: startOfDay(input.endDate) });

export async function createOpportunity(input, adminId) {
  const values = withDays(input);
  requireDateOrder(values);
  if (hasStarted(values)) throw new AppError('The start date must be in the future.', 400);
  const opportunity = await Opportunity.create({ ...values, createdBy: adminId });
  return present(opportunity.toObject());
}

const activeStudents = (opportunityId) =>
  OpportunitySignup.distinct('student', { opportunity: opportunityId, status: SIGNUP_STATUS.ACTIVE });

/** Saves every field. Signed-up students are told when the dates or the pay change. */
export async function updateOpportunity(opportunityId, input) {
  const current = await Opportunity.findById(opportunityId).lean();
  if (!current) throw new AppError('Opportunity not found.', 404);
  if (hasEnded(current)) throw new AppError('This opportunity has ended and can no longer be changed.', 409);

  const values = withDays(input);
  requireDateOrder(values);
  const moved = (field) => values[field].getTime() !== new Date(current[field]).getTime();
  if (moved('startDate') && hasStarted(current)) {
    throw new AppError('The start date cannot change after the opportunity has started.', 409);
  }
  if (moved('startDate') && hasStarted(values)) throw new AppError('The start date must be in the future.', 400);
  if (hasEnded(values)) throw new AppError('The end date cannot be in the past.', 400);

  const updated = await Opportunity.findOneAndUpdate(
    { _id: opportunityId, ...(values.places !== null && { placesTaken: { $lte: values.places } }) },
    { $set: values },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new AppError('There are already more students signed up than this number of places.', 409);

  const typeChanged = (values.type || 'paid') !== (current.type || 'paid');
  if (moved('startDate') || moved('endDate') || values.pay !== current.pay || typeChanged) {
    const payText = updated.type === 'volunteer' ? 'is unpaid volunteering' : `pays ${updated.pay} EGP`;
    await createNotifications(await activeStudents(opportunityId), {
      title: 'Opportunity details changed',
      message: `The dates or pay of "${updated.title}" changed. It now runs from ${formatDate(updated.startDate)} to ${formatDate(updated.endDate)} and ${payText}.`,
      category: 'system',
      link: STUDENT_PAGE,
    });
  }
  return present(updated);
}

export async function listOpportunitySignups(opportunityId, page) {
  if (!(await Opportunity.exists({ _id: opportunityId }))) throw new AppError('Opportunity not found.', 404);
  const filter = { opportunity: opportunityId };
  const [items, total] = await Promise.all([
    OpportunitySignup.find(filter).sort({ createdAt: 1 }).skip(page.skip).limit(page.limit).populate('student', 'fullName email').lean(),
    OpportunitySignup.countDocuments(filter),
  ]);
  const profiles = await StudentProfile.find({ user: { $in: items.map((item) => item.student?._id) } }).select('user studentId').lean();
  const studentIds = new Map(profiles.map((profile) => [String(profile.user), profile.studentId]));
  return pageResult(items.map((item) => ({ ...item, studentId: studentIds.get(String(item.student?._id)) || null })), total, page);
}

/** After the end date, the administrator records who completed the full duration. */
export async function decideCompletions(opportunityId, signupIds, decision, adminId) {
  const opportunity = await Opportunity.findById(opportunityId).lean();
  if (!opportunity) throw new AppError('Opportunity not found.', 404);
  if (!hasEnded(opportunity)) {
    throw new AppError(`Completion can be confirmed only after the last day, ${formatDate(opportunity.endDate)}.`, 409);
  }

  const decided = [];
  for (const id of signupIds) {
    // One at a time, so a student who opts out meanwhile is skipped and not notified.
    const signup = await OpportunitySignup.findOneAndUpdate(
      { _id: id, opportunity: opportunityId, status: SIGNUP_STATUS.ACTIVE },
      { $set: { status: decision, decidedAt: new Date(), decidedBy: adminId } },
    ).select('student').lean();
    if (signup) decided.push(signup.student);
  }
  const completed = decision === SIGNUP_STATUS.COMPLETED;
  await createNotifications(decided, {
    title: completed ? 'Your certificate is ready' : 'Opportunity not completed',
    message: completed
      ? `You completed "${opportunity.title}". Download your certificate from My sign-ups.`
      : `"${opportunity.title}" was recorded as not completed, so it has no certificate.`,
    category: 'system',
    link: STUDENT_PAGE,
  });
  return { updated: decided.length };
}
