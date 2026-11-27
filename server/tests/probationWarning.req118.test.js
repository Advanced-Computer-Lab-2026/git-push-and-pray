import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Mail from '../src/models/Mail.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import { mailService } from '../src/services/mailService.js';
import { processCompletedTermProbationWarnings } from '../src/services/probationWarningService.js';

const STUDENT_ID = '64f000000000000000000001';
const PROFILE_ID = '64f000000000000000000002';
const TERM_IDS = [
  '64f000000000000000000011',
  '64f000000000000000000012',
  '64f000000000000000000013',
  '64f000000000000000000014',
  '64f000000000000000000015',
];

const query = (value) => ({
  select() { return this; },
  lean: async () => value,
});

async function withMocks(models, run) {
  const originals = new Map();
  for (const [model, methods] of models) {
    originals.set(model, Object.fromEntries(Object.keys(methods).map((key) => [key, model[key]])));
    Object.assign(model, methods);
  }
  try {
    return await run();
  } finally {
    for (const [model] of models) Object.assign(model, originals.get(model));
  }
}

test('Req 118: warns once after two consecutive probation terms and resets for a new streak', async () => {
  const terms = TERM_IDS.map((id, index) => ({
    _id: new mongoose.Types.ObjectId(id),
    status: index === 0 ? 'Completed' : 'Upcoming',
    academicYear: `202${index}/202${index + 1}`,
    season: index % 2 === 0 ? 'Fall' : 'Spring',
    dates: { termEnd: new Date(Date.UTC(2026 + index, 5, 1)) },
  }));
  const profile = {
    _id: new mongoose.Types.ObjectId(PROFILE_ID),
    user: new mongoose.Types.ObjectId(STUDENT_ID),
    gpa: 3.7,
    probationSemesterHistory: [],
    consecutiveProbationSemesters: 0,
    probationWarningStreakStartTerm: null,
    probationWarningSentAt: null,
  };
  const mailRecords = new Map();
  let userFilter;

  await withMocks([
    [AcademicTerm, {
      findById: (id) => query(terms.find((term) => String(term._id) === String(id))),
      find: () => query(terms),
    }],
    [User, {
      find: (filter) => {
        userFilter = filter;
        return query([{
          _id: profile.user,
          fullName: 'Student Example',
          email: 'student.example@student.guc.edu.eg',
        }]);
      },
    }],
    [StudentProfile, {
      find: () => query([profile]),
      updateOne: async (filter, update) => {
        if (update.$push) {
          const entry = update.$push.probationSemesterHistory;
          if (profile.probationSemesterHistory.some((record) => String(record.term) === String(entry.term))) {
            return { modifiedCount: 0 };
          }
          profile.probationSemesterHistory.push(entry);
        }
        if (update.$set) {
          if (update.$set['probationSemesterHistory.$.termEnd']) {
            const record = profile.probationSemesterHistory.find(
              (item) => String(item.term) === String(filter['probationSemesterHistory.term']),
            );
            Object.assign(record, {
              termEnd: update.$set['probationSemesterHistory.$.termEnd'],
              gpa: update.$set['probationSemesterHistory.$.gpa'],
              onProbation: update.$set['probationSemesterHistory.$.onProbation'],
              evaluatedAt: update.$set['probationSemesterHistory.$.evaluatedAt'],
            });
          } else {
            Object.assign(profile, update.$set);
          }
        }
        return { modifiedCount: 1 };
      },
      findById: () => query(profile),
    }],
    [mailService, {
      sendMail: async (document) => {
        assert.equal(document.deliverExternally, true);
        const existing = mailRecords.get(document.idempotencyKey);
        if (existing) return existing;
        const saved = {
          ...document,
          _id: new mongoose.Types.ObjectId(),
          sentAt: document.sentAt || new Date(),
          emailDeliveredAt: new Date(),
        };
        mailRecords.set(document.idempotencyKey, saved);
        return saved;
      },
    }],
  ], async () => {
    await processCompletedTermProbationWarnings(terms[0]._id);
    assert.equal(profile.consecutiveProbationSemesters, 1);
    assert.equal(mailRecords.size, 0);

    terms[1].status = 'Completed';
    await processCompletedTermProbationWarnings(terms[1]._id);
    assert.equal(profile.consecutiveProbationSemesters, 2);
    assert.equal(mailRecords.size, 1);

    await processCompletedTermProbationWarnings(terms[1]._id);
    assert.equal(profile.probationSemesterHistory.length, 2);
    assert.equal(mailRecords.size, 1);

    profile.gpa = 3.69;
    terms[2].status = 'Completed';
    await processCompletedTermProbationWarnings(terms[2]._id);
    assert.equal(profile.consecutiveProbationSemesters, 0);
    assert.equal(profile.probationWarningSentAt, null);

    profile.gpa = 3.8;
    terms[3].status = 'Completed';
    await processCompletedTermProbationWarnings(terms[3]._id);
    assert.equal(profile.consecutiveProbationSemesters, 1);

    terms[4].status = 'Completed';
    await processCompletedTermProbationWarnings(terms[4]._id);
    assert.equal(profile.consecutiveProbationSemesters, 2);
    assert.equal(mailRecords.size, 2);
  });

  assert.deepEqual(userFilter, { role: 'advising-student' });
  const mail = [...mailRecords.values()][0];
  assert.equal(mail.type, 'probation_warning');
  assert.equal(mail.recipient.email, 'student.example@student.guc.edu.eg');
  assert.match(
    mail.body,
    /If you do not leave probation in the following semester, you may be exposed to termination from the university\./,
  );
});

test('Req 118: Mail schema allows system-generated probation warning records', () => {
  const mail = new Mail({
    recipient: {
      user: new mongoose.Types.ObjectId(STUDENT_ID),
      email: 'student.example@student.guc.edu.eg',
    },
    subject: 'Academic Probation Warning',
    body: 'If you do not leave probation next semester, you may be exposed to termination.',
    type: 'probation_warning',
    idempotencyKey: `probation-warning:${STUDENT_ID}:${TERM_IDS[0]}`,
    triggeredBy: { fullName: 'GUC Advising System' },
  });

  assert.equal(mail.validateSync(), undefined);
});
