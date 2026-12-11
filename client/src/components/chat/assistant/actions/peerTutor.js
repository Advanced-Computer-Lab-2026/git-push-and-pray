import { peerTutorApi } from '../../../../services/peerTutorService';
import { extractChoice, extractNumber } from '../commandParser';
import { ADM, ADV, S, courseParam, many, option, plural, textAfter } from './helpers';

const DECISIONS = [
  { value: 'approved', words: ['approve', 'accept', 'allow', 'yes to'] },
  { value: 'rejected', words: ['reject', 'decline', 'deny', 'refuse'] },
];
const REWARD_TYPES = [
  { value: 'wallet', words: ['wallet', 'money', 'cash'] },
  { value: 'extraHoursVoucher', words: ['voucher', 'extra hour', 'extra-hour'] },
];
const POLICY_FIELDS = [
  { value: 'hourlyReward', label: 'reward per hour', words: ['hourly', 'per hour', 'hour reward', 'hourly reward'] },
  { value: 'improvementBonus', label: 'improvement bonus', words: ['bonus', 'improvement'] },
  { value: 'weeklyHoursCap', label: 'weekly hours cap', words: ['weekly', 'cap', 'hours per week'] },
  { value: 'termBudget', label: 'term budget', words: ['budget'] },
  { value: 'minCourseGrade', label: 'minimum course grade', words: ['course grade', 'minimum grade', 'min grade'] },
  { value: 'minGPA', label: 'minimum GPA', words: ['gpa'] },
];

const tutorDecision = {
  name: 'decision',
  ask: 'Should I approve or reject them?',
  extract: (text) => extractChoice(text, DECISIONS),
  resolve: async (value) => (['approved', 'rejected'].includes(value) ? { value, label: value === 'approved' ? 'approve' : 'reject' } : { ask: 'Approve or reject?' }),
};

// The Peer Tutor Program.
export const PEER_TUTOR_ACTIONS = [
  {
    id: 'apply_as_tutor',
    roles: [S],
    description: 'Apply to become a peer tutor for a course',
    match: [['apply', 'become', 'sign up', 'register', 'volunteer'], ['tutor']],
    examples: ['Apply as a tutor for CSEN 301'],
    params: [courseParam(peerTutorApi.searchAllCourses, 'Which course do you want to tutor? Say its code, for example CSEN 301.')],
    prepare: async ({ course }) => {
      const check = await peerTutorApi.checkEligibility(course._id);
      return check.eligible ? {} : { stop: `You are not eligible to tutor ${course.code} yet: ${check.reasons.join(' ')}` };
    },
    confirm: ({ course }) => `You are eligible. Send your application to tutor ${course.code}?`,
    run: async ({ course }) => {
      await peerTutorApi.applyAsTutor(course._id);
      return { reply: `Application sent to tutor ${course.code}. Your advisor will review it.`, navigate: '/peer-tutor' };
    },
  },
  {
    id: 'request_tutor',
    roles: [S],
    description: 'Find and request a peer tutor for a course',
    match: [['find', 'request', 'need', 'get', 'want', 'book', 'look for'], ['tutor', 'tutoring', 'help with']],
    examples: ['Find me a tutor for CSEN 301'],
    params: [
      courseParam(peerTutorApi.searchCourses, 'Which course do you need help with?'),
      {
        name: 'tutor',
        free: true,
        ask: 'Which tutor would you like?',
        extract: () => null,
        resolve: async (value, ctx, { course }) => {
          const { items } = await peerTutorApi.courseTutors(course._id, 1);
          if (!items.length) return { error: `There are no approved tutors for ${course.code} yet.` };
          const options = items.map((t) => option(t.tutor, `${t.tutor.fullName}${t.rating ? ` (${t.rating} stars)` : ''}`));
          if (value) {
            const picked = options.find((o) => o.label.toLowerCase().includes(String(value).toLowerCase()));
            if (picked) return picked;
          }
          return many(options, `These students tutor ${course.code}. Which one would you like?`);
        },
      },
    ],
    confirm: ({ course }, labels) => `Request ${labels.tutor} as your ${course.code} tutor? Your advisor approves pairings.`,
    run: async ({ course, tutor }) => {
      await peerTutorApi.requestPairing(tutor._id, course._id);
      return { reply: 'Request sent. You will get a notification when your advisor decides.', navigate: '/peer-tutor/sessions' };
    },
  },
  {
    id: 'message_pairing',
    roles: [S],
    description: 'Send a message to my peer tutor or tutee',
    match: [['message', 'tell', 'send', 'text', 'write to'], ['tutor', 'tutee', 'pairing']],
    examples: ['Tell my tutor that I am free on Sunday'],
    params: [
      {
        name: 'pairing',
        ask: 'Which pairing?',
        extract: () => null,
        resolve: async (value, ctx) => {
          const { items } = await peerTutorApi.pairings({ status: 'approved', limit: 20 });
          if (!items.length) return { error: 'You have no approved tutoring pairings yet.' };
          const options = items.map((p) => {
            const isTutor = String(p.tutor._id) === String(ctx.userId);
            return option(p, `${p.course.code} with ${isTutor ? p.tutee.fullName : p.tutor.fullName}`);
          });
          return many(options, 'Which conversation should I send it to?');
        },
      },
      {
        name: 'text',
        free: true,
        ask: 'What should the message say?',
        extract: (text) => textAfter(text, ['that', 'saying', 'say', 'message']),
        resolve: async (value) => (String(value || '').trim().length > 0 ? { value: String(value).trim(), label: String(value).trim() } : { ask: 'What should the message say?' }),
      },
    ],
    confirm: (params, labels) => `Send "${params.text}" to ${labels.pairing}? Remember your advisor can read these messages.`,
    run: async ({ pairing, text }) => {
      await peerTutorApi.sendMessage(pairing._id, text);
      return { reply: 'Message sent.' };
    },
  },
  {
    id: 'decide_tutor_applications',
    roles: [ADV],
    description: 'Approve or reject all pending peer tutor applications',
    match: [['approve', 'accept', 'reject', 'decline', 'deny'], ['tutor application', 'applications', 'tutor request', 'tutors']],
    examples: ['Approve all pending tutor applications'],
    params: [tutorDecision],
    prepare: async (params) => {
      const { items, pagination } = await peerTutorApi.tutorProfiles({ status: 'pending', limit: 50 });
      if (!items.length) return { stop: 'There are no pending tutor applications.' };
      params.ids = items.map((p) => p._id);
      params.names = items.map((p) => `${p.student.fullName} (${p.course.code})`);
      params.more = pagination.total > items.length;
      return {};
    },
    confirm: (params, labels) => `${labels.decision === 'approve' ? 'Approve' : 'Reject'} ${plural(params.ids.length, 'application')}: ${params.names.join(', ')}?`,
    run: async ({ ids, decision, more }) => {
      const result = await peerTutorApi.decideTutors(ids, decision);
      return { reply: `${plural(result.updated, 'application')} ${decision}.${more ? ' More are waiting; say it again to continue.' : ''}` };
    },
  },
  {
    id: 'decide_pairings',
    roles: [ADV],
    description: 'Approve or reject all pending peer tutoring pairing requests',
    match: [['approve', 'accept', 'reject', 'decline', 'deny'], ['pairing', 'pair request', 'tutoring request', 'pairs']],
    examples: ['Approve all pairing requests with wallet rewards'],
    params: [
      tutorDecision,
      {
        name: 'rewardType',
        when: (params) => params.decision === 'approved',
        ask: 'How should these tutors be rewarded: wallet credit or an extra-hours voucher?',
        extract: (text) => extractChoice(text, REWARD_TYPES),
        resolve: async (value) => (['wallet', 'extraHoursVoucher'].includes(value) ? { value, label: value === 'wallet' ? 'wallet credit' : 'extra-hours voucher' } : { ask: 'Wallet credit or extra-hours voucher?' }),
      },
    ],
    prepare: async (params) => {
      const { items } = await peerTutorApi.pairings({ status: 'pending', limit: 50 });
      if (!items.length) return { stop: 'There are no pending pairing requests.' };
      params.ids = items.map((p) => p._id);
      params.names = items.map((p) => `${p.tutor.fullName} tutoring ${p.tutee.fullName} (${p.course.code})`);
      return {};
    },
    confirm: (params, labels) => `${labels.decision === 'approve' ? 'Approve' : 'Reject'} ${plural(params.ids.length, 'pairing')}${labels.rewardType ? ` with ${labels.rewardType}` : ''}: ${params.names.join('; ')}?`,
    run: async ({ ids, decision, rewardType }) => {
      const result = await peerTutorApi.decidePairings(ids, decision, rewardType);
      return { reply: `${plural(result.updated, 'pairing')} ${decision}. The students were notified.` };
    },
  },
  {
    id: 'set_tutor_policy',
    roles: [ADM],
    description: 'Change a peer tutor program policy value (hourly reward, bonus, weekly cap, budget, minimum GPA or grade)',
    match: [['set', 'change', 'update', 'make', 'raise', 'lower', 'increase', 'decrease'], ['hourly', 'reward', 'bonus', 'cap', 'budget', 'gpa', 'grade']],
    examples: ['Set the hourly reward to 120'],
    params: [
      {
        name: 'field',
        ask: 'Which setting? Reward per hour, improvement bonus, weekly hours cap, term budget, minimum GPA or minimum course grade.',
        extract: (text) => extractChoice(text, POLICY_FIELDS),
        resolve: async (value) => {
          const field = POLICY_FIELDS.find((f) => f.value === value);
          return field ? { value, label: field.label } : { ask: 'Which setting should I change?' };
        },
      },
      {
        name: 'value',
        ask: 'What should the new value be?',
        extract: (text) => extractNumber(text.replace(/\b[a-z]{2,5}\s?\d{3}\b/i, '')),
        resolve: async (value) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? { value: Number(value), label: String(value) } : { ask: 'Please say a number.' }),
      },
    ],
    confirm: (params, labels) => `Set the ${labels.field} to ${params.value}?`,
    run: async ({ field, value }) => {
      await peerTutorApi.savePolicy({ [field]: value });
      return { reply: 'Policy updated.', navigate: '/peer-tutor/admin' };
    },
  },
  {
    id: 'tutor_program_results',
    roles: [ADM, ADV],
    description: 'Summarise the peer tutor program results this term',
    match: [['tutor', 'tutoring'], ['result', 'stats', 'statistics', 'how is', 'how are', 'summary', 'report']],
    examples: ['How is the tutoring program doing?'],
    params: [],
    confirm: null,
    run: async () => {
      const r = await peerTutorApi.getResults();
      const improvement = r.averageImprovement === null ? 'no improvement measured yet' : `an average improvement of ${r.averageImprovement} points across ${r.measuredPairings} pairings`;
      return { reply: `This term (${r.term}) ${r.hoursPaid} tutoring hours were paid, ${r.amountPaid} of ${r.termBudget} EGP used, with ${improvement}.` };
    },
  },
];
