import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { mailService } from './mailService.js';

const STUDENT_EMAIL_DOMAIN = '@student.guc.edu.eg';

function termTimestamp(term) {
  const value = term.dates?.termEnd || term.dates?.termStart || term.createdAt;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function probationStreaks(history, orderedTerms) {
  const records = new Map(history.map((record) => [String(record.term), record]));
  let lastRecordedIndex = -1;
  for (let index = 0; index < orderedTerms.length; index += 1) {
    if (records.has(String(orderedTerms[index]._id))) lastRecordedIndex = index;
  }

  const streaks = [];
  let count = 0;
  let startTerm = null;
  let previousIndex = null;

  for (let index = 0; index <= lastRecordedIndex; index += 1) {
    const term = orderedTerms[index];
    const record = records.get(String(term._id));
    if (!record || !record.onProbation) {
      count = 0;
      startTerm = null;
      previousIndex = null;
      continue;
    }

    if (count > 0 && previousIndex === index - 1) {
      count += 1;
    } else {
      count = 1;
      startTerm = term._id;
    }
    previousIndex = index;
    if (count === 2) streaks.push({ startTerm, endTerm: term._id });
  }

  return { streaks, consecutive: count, currentStreakStartTerm: startTerm };
}

function warningEmailBody(fullName) {
  return [
    `Dear ${fullName},`,
    '',
    'Your GPA has placed you on academic probation for two consecutive semesters.',
    'If you do not leave probation in the following semester, you may be exposed to termination from the university.',
    '',
    'Please contact your academic advisor to discuss your academic progress.',
    '',
    'GUC Advising System',
  ].join('\n');
}

async function evaluateStudent(profile, user, term, orderedTerms) {
  if (profile.gpa === null || profile.gpa === undefined || !Number.isFinite(Number(profile.gpa))) {
    return { skipped: true, warnings: [] };
  }

  const gpa = Number(profile.gpa);
  const existingTermRecord = (profile.probationSemesterHistory || []).some(
    (record) => String(record.term) === String(term._id),
  );
  const termRecord = {
    term: term._id,
    termEnd: term.dates.termEnd,
    gpa,
    onProbation: gpa >= 3.7,
    evaluatedAt: new Date(),
  };

  if (existingTermRecord) {
    await StudentProfile.updateOne(
      { _id: profile._id, 'probationSemesterHistory.term': term._id },
      {
        $set: {
          'probationSemesterHistory.$.termEnd': termRecord.termEnd,
          'probationSemesterHistory.$.gpa': termRecord.gpa,
          'probationSemesterHistory.$.onProbation': termRecord.onProbation,
          'probationSemesterHistory.$.evaluatedAt': termRecord.evaluatedAt,
        },
      },
    );
  } else {
    await StudentProfile.updateOne(
      { _id: profile._id, 'probationSemesterHistory.term': { $ne: term._id } },
      { $push: { probationSemesterHistory: termRecord } },
    );
  }

  const evaluatedProfile = await StudentProfile.findById(profile._id)
    .select(
      'probationSemesterHistory consecutiveProbationSemesters probationWarningStreakStartTerm probationWarningSentAt',
    )
    .lean();
  const { streaks, consecutive, currentStreakStartTerm } = probationStreaks(
    evaluatedProfile.probationSemesterHistory || [],
    orderedTerms,
  );

  const previousStreakStart = String(evaluatedProfile.probationWarningStreakStartTerm || '');
  const nextStreakStart = currentStreakStartTerm ? String(currentStreakStartTerm) : '';
  const warningSentAt =
    previousStreakStart === nextStreakStart ? evaluatedProfile.probationWarningSentAt : null;

  await StudentProfile.updateOne(
    { _id: profile._id },
    {
      $set: {
        consecutiveProbationSemesters: consecutive,
        probationWarningStreakStartTerm: currentStreakStartTerm,
        probationWarningSentAt: warningSentAt,
      },
    },
  );

  const warnings = [];
  for (const streak of streaks) {
    const email = String(user.email || '').trim().toLowerCase();
    if (!email.endsWith(STUDENT_EMAIL_DOMAIN)) {
      warnings.push({
        userId: String(user._id),
        reason: 'Student email is not an @student.guc.edu.eg address.',
      });
      continue;
    }

    try {
      const mail = await mailService.sendMail({
        recipient: { user: user._id, email },
        sender: 'GUC Advising System',
        subject: 'Academic Probation Warning',
        body: warningEmailBody(user.fullName || 'Student'),
        type: 'probation_warning',
        triggeredBy: { fullName: 'GUC Advising System' },
        idempotencyKey: `probation-warning:${user._id}:${streak.startTerm}`,
        deliverExternally: true,
      });

      if (nextStreakStart === String(streak.startTerm)) {
        await StudentProfile.updateOne(
          { _id: profile._id },
          { $set: { probationWarningSentAt: mail.sentAt || new Date() } },
        );
      }
      warnings.push({ userId: String(user._id), sent: true });
    } catch (error) {
      warnings.push({ userId: String(user._id), reason: error.message });
    }
  }

  return { skipped: false, warnings };
}

export async function processCompletedTermProbationWarnings(termId) {
  if (!mongoose.isObjectIdOrHexString(termId)) {
    throw new AppError('Invalid academic term ID.', 400);
  }

  const term = await AcademicTerm.findById(termId).lean();
  if (!term || term.status !== 'Completed') {
    throw new AppError('Completed academic term not found.', 404);
  }
  if (!term.dates?.termEnd || !Number.isFinite(new Date(term.dates.termEnd).getTime())) {
    throw new AppError('Completed academic term has no valid end date.', 400);
  }

  const [users, terms] = await Promise.all([
    User.find({ role: ROLES.ADVISING_STUDENT }).select('_id fullName email').lean(),
    AcademicTerm.find({}).select('_id dates.termStart dates.termEnd createdAt').lean(),
  ]);
  const usersById = new Map(users.map((user) => [String(user._id), user]));
  const profiles = await StudentProfile.find({ user: { $in: users.map((user) => user._id) } })
    .select(
      'user gpa probationSemesterHistory consecutiveProbationSemesters probationWarningStreakStartTerm probationWarningSentAt',
    )
    .lean();

  const orderedTerms = terms
    .filter((entry) => termTimestamp(entry) !== null)
    .sort(
      (left, right) =>
        termTimestamp(left) - termTimestamp(right) ||
        String(left._id).localeCompare(String(right._id)),
    );
  if (!orderedTerms.some((entry) => String(entry._id) === String(term._id))) {
    throw new AppError('Completed academic term is missing from the term history.', 500);
  }

  const result = { evaluated: 0, skipped: 0, warnings: [] };
  for (const profile of profiles) {
    const user = usersById.get(String(profile.user));
    if (!user) continue;

    try {
      const evaluation = await evaluateStudent(profile, user, term, orderedTerms);
      if (evaluation.skipped) {
        result.skipped += 1;
        continue;
      }
      result.evaluated += 1;
      result.warnings.push(...evaluation.warnings);
    } catch (error) {
      result.warnings.push({ userId: String(user._id), reason: error.message });
    }
  }

  return result;
}
