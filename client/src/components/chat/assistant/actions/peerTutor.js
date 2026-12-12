import { peerTutorApi } from '../../../../services/peerTutorService';
import { extractChoice, extractCourseCode, extractNumber } from '../commandParser';
import { ADM, ADV, N, S, courseParam, many, option, plural, textAfter, textParam } from './helpers';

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

const pairingParam = {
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
    return many(options, 'Which tutoring pairing would you like?');
  },
};

// The Peer Tutor Program.
export const PEER_TUTOR_ACTIONS = [
  {
    id: 'apply_as_tutor',
    roles: [S, N],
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
    roles: [S, N],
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
    id: 'tutor_shared_times', roles: [S, N],
    description: 'Find shared free times for a tutoring pairing',
    match: [['free time', 'availability', 'both free'], ['tutor', 'pairing']],
    examples: ['When are my tutor and I both free?'],
    params: [pairingParam],
    run: async ({ pairing }) => {
      const times = await peerTutorApi.suggestedTimes(pairing._id);
      return { reply: times.length ? times.map((slot) => `${slot.day} ${slot.start} to ${slot.end}`).join('\n') : 'Your schedules have no shared free slots.' };
    },
  },
  {
    id: 'schedule_tutor_session', roles: [S, N],
    description: 'Schedule a tutoring session with an approved pairing',
    match: [['schedule', 'book', 'arrange'], ['tutoring session', 'tutor session']],
    examples: ['Schedule a tutoring session'],
    params: [pairingParam, ...['start', 'end'].map((name) => ({
      name, free: true, extract: () => null,
      ask: `What local date and time should the session ${name}? Use YYYY-MM-DD HH:MM.`,
      resolve: async (value) => {
        const local = String(value || '').trim().replace(' ', 'T');
        const date = new Date(local);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !Number.isFinite(date.getTime())) return { ask: 'Enter a date and time, for example 2027-01-18 14:30.' };
        return { value: date.toISOString(), label: date.toLocaleString() };
      },
    }))],
    prepare: async ({ start, end }) => {
      const hours = (Date.parse(end) - Date.parse(start)) / 3600000;
      return hours > 0 && hours <= 4 ? {} : { stop: 'The end must be after the start and within four hours. Please schedule the session again.' };
    },
    confirm: (params, labels) => `Schedule ${labels.pairing} from ${labels.start} to ${labels.end}?`,
    run: async ({ pairing, start, end }) => {
      await peerTutorApi.scheduleSession(pairing._id, start, end);
      return { reply: 'Session scheduled.', navigate: '/peer-tutor/sessions' };
    },
  },
  {
    id: 'message_pairing',
    roles: [S, N],
    description: 'Send a message to my peer tutor or tutee',
    match: [['message', 'tell', 'send', 'text', 'write to'], ['tutor', 'tutee', 'pairing']],
    examples: ['Tell my tutor that I am free on Sunday'],
    params: [
      pairingParam,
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
  {
    id: 'view_tutor_policy',
    roles: [ADM],
    description: 'Read out the current peer tutor program rules',
    match: [['what', 'show', 'current', 'read', 'tell'], ['tutor policy', 'tutoring policy', 'tutor rules', 'tutoring rules', 'program rules']],
    examples: ['What are the current tutoring rules?'],
    params: [],
    confirm: null,
    run: async () => {
      const p = await peerTutorApi.getPolicy();
      return { reply: `Tutors need a GPA of ${p.minGPA} or better and a course grade of ${p.minCourseGrade} or better. They earn ${p.hourlyReward} EGP per hour plus a ${p.improvementBonus} EGP improvement bonus, for at most ${p.weeklyHoursCap} hours a week per pairing, from a term budget of ${p.termBudget} EGP.` };
    },
  },
  {
    id: 'confirm_tutor_session',
    roles: [S, N],
    description: 'Confirm that a tutoring session took place (the tutor is paid once both students confirm)',
    match: [['confirm', 'verify', 'attended', 'happened', 'took place'], ['session']],
    examples: ['Confirm my tutoring session'],
    params: [
      {
        name: 'session',
        ask: 'Which session?',
        extract: () => null,
        resolve: async (value, ctx) => {
          const { items: pairings } = await peerTutorApi.pairings({ status: 'approved', limit: 20 });
          const open = [];
          for (const pairing of pairings) {
            const isTutor = String(pairing.tutor._id) === String(ctx.userId);
            const { items } = await peerTutorApi.sessions(pairing._id, 1);
            items
              .filter((s) => !(isTutor ? s.tutorConfirmed : s.tuteeConfirmed) && new Date(s.end) <= new Date())
              .forEach((s) => open.push(option({ ...s, isTutor }, `${pairing.course.code} with ${isTutor ? pairing.tutee.fullName : pairing.tutor.fullName}, ${new Date(s.start).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`)));
          }
          if (!open.length) return { error: 'You have no finished sessions waiting for your confirmation.' };
          return many(open, 'Which session should I confirm?');
        },
      },
      {
        name: 'rating',
        when: (params) => !params.session.isTutor,
        ask: 'How would you rate the session from 1 to 5? Say "skip" to leave no rating.',
        extract: (text) => {
          const n = extractNumber(text);
          return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
        },
        free: true,
        resolve: async (value) => {
          if (/^(skip|none|no rating)$/i.test(String(value ?? '').trim())) return { value: 0, label: 'no rating' };
          const n = Number(value);
          return Number.isInteger(n) && n >= 1 && n <= 5 ? { value: n, label: `${n} stars` } : { ask: 'Please say a number from 1 to 5, or "skip".' };
        },
      },
    ],
    confirm: (params, labels) => `Confirm that the session ${labels.session} took place${params.rating ? `, rating it ${params.rating} out of 5` : ''}?`,
    run: async ({ session, rating }) => {
      const result = await peerTutorApi.confirmSession(session._id, rating || undefined);
      return { reply: result?.reward ? `Session verified by both of you. The tutor's reward: ${result.reward.amount} (${result.reward.status}).` : 'Confirmed. The session is verified once the other student confirms too.' };
    },
  },
  {
    id: 'take_practice_test',
    roles: [S, N],
    description: 'Take a practice test question by question (pre-test before tutoring, post-test after)',
    match: [['take', 'start', 'do', 'begin', 'sit'], ['practice test', 'pre-test', 'pretest', 'post-test', 'posttest', 'quiz', 'test']],
    examples: ['Take the practice test for CSEN 301'],
    params: [
      {
        name: 'test',
        ask: 'Which practice test?',
        extract: (text) => extractCourseCode(text),
        resolve: async (value) => {
          const { items } = await peerTutorApi.tests({ limit: 20 });
          if (!items.length) return { error: 'There are no approved practice tests yet.' };
          const options = items.map((t) => option(t, `${t.course?.code} ${t.material?.title || 'practice test'}`));
          const hits = value ? options.filter((o) => o.value.course?.code === value) : [];
          return many(hits.length ? hits : options, 'Which practice test?');
        },
      },
      {
        name: 'answers',
        repeat: true,
        ask: 'Here is the first question.',
        extract: () => null,
        resolve: async (value, ctx, params) => {
          if (!params.questions) {
            const [test, attempts] = await Promise.all([peerTutorApi.test(params.test._id), peerTutorApi.myAttempts(1)]);
            const taken = (attempts.items || []).filter((a) => String(a.test?._id || a.test) === String(params.test._id)).map((a) => a.kind);
            if (taken.includes('post')) return { error: 'You already took both the pre-test and the post-test for this test.' };
            params.kind = taken.includes('pre') ? 'post' : 'pre';
            params.questions = test.questions;
          }
          const answered = Array.isArray(value) ? value.length : 0;
          const total = params.questions.length;
          if (answered >= total) return { value, label: `${total} answers` };
          const q = params.questions[answered];
          return {
            ask: `${params.kind === 'pre' ? 'Pre-test' : 'Post-test'}, question ${answered + 1} of ${total} (${q.topic}): ${q.q}`,
            options: q.options.map((text, index) => option(index, text)),
          };
        },
      },
    ],
    confirm: (params) => `Submit your ${params.answers.length} answers for the ${params.kind}-test?`,
    run: async ({ test, kind, answers }) => {
      const { items: pairings } = await peerTutorApi.pairings({ status: 'approved', limit: 20 });
      const pairing = pairings.find((p) => p.course?._id === test.course?._id || p.course?.code === test.course?.code);
      const result = await peerTutorApi.submitAttempt(test._id, { kind, answers, pairingId: pairing?._id });
      const improvement = kind === 'post' && result.improvement !== null && result.improvement !== undefined ? ` That is ${result.improvement >= 0 ? 'an improvement' : 'a change'} of ${result.improvement} points since your pre-test.` : '';
      return { reply: `You scored ${result.score}%.${improvement} The AI model is now writing your report on weak topics; say "show my test report" in a minute.` };
    },
  },
  {
    id: 'practice_test_report',
    roles: [S, N],
    description: 'Read my latest practice test report with my weak topics',
    match: [['show', 'read', 'what', 'my', 'get'], ['test report', 'weak topic', 'test result', 'my report', 'how did i do']],
    examples: ['Show my test report'],
    params: [],
    confirm: null,
    run: async () => {
      const { items } = await peerTutorApi.myAttempts(1);
      if (!items?.length) return { reply: 'You have not taken a practice test yet.' };
      const latest = items[0];
      const { report, improvement } = await peerTutorApi.report(latest._id);
      if (report?.status !== 'ready') return { reply: `You scored ${latest.score}% on the ${latest.kind}-test. The AI report is still being written; ask again in a minute.` };
      const weak = report.weakTopics?.length ? `Topics to work on: ${report.weakTopics.join(', ')}.` : 'No weak topics: well done.';
      const change = improvement !== null && improvement !== undefined ? ` Improvement since the pre-test: ${improvement} points.` : '';
      return { reply: `${latest.test?.course?.code || 'Practice'} ${latest.kind}-test: ${latest.score}%.${change} ${weak}\n\n${report.summary || ''}`.trim() };
    },
  },
  {
    id: 'read_pairing_messages',
    roles: [S, N, ADV],
    description: 'Read the latest messages of a tutoring pairing',
    match: [['read', 'show', 'check', 'any', 'latest', 'what did'], ['messages', 'tutoring messages', 'tutor messages', 'chat', 'conversation']],
    examples: ['Read my tutoring messages'],
    params: [
      {
        name: 'pairing',
        ask: 'Which pairing?',
        extract: () => null,
        resolve: async (value, ctx) => {
          const { items } = await peerTutorApi.pairings({ status: 'approved', limit: 20 });
          if (!items.length) return { error: 'There are no approved tutoring pairings.' };
          const options = items.map((p) => {
            if (ctx.role === ADV) return option(p, `${p.course.code}: ${p.tutor.fullName} tutoring ${p.tutee.fullName}`);
            const isTutor = String(p.tutor._id) === String(ctx.userId);
            return option(p, `${p.course.code} with ${isTutor ? p.tutee.fullName : p.tutor.fullName}`);
          });
          return many(options, 'Which conversation?');
        },
      },
    ],
    confirm: null,
    run: async ({ pairing }) => {
      const { items } = await peerTutorApi.messages(pairing._id, 1);
      if (!items?.length) return { reply: 'There are no messages in this conversation yet.' };
      const latest = items.slice(0, 5).reverse().map((m) => `${m.sender?.fullName || 'Student'}: ${m.text}`);
      return { reply: `Latest messages:\n\n${latest.join('\n\n')}` };
    },
  },
  {
    id: 'set_pairing_reward',
    roles: [ADV],
    description: 'Change how a tutor in an approved pairing is rewarded (wallet credit or extra-hours voucher)',
    match: [['change', 'set', 'switch', 'make'], ['reward', 'voucher', 'paid in', 'payment type']],
    examples: ['Change the tutor reward to a voucher'],
    params: [
      {
        name: 'pairing',
        ask: 'Which pairing?',
        extract: () => null,
        resolve: async () => {
          const { items } = await peerTutorApi.pairings({ status: 'approved', limit: 20 });
          if (!items.length) return { error: 'There are no approved pairings.' };
          return many(items.map((p) => option(p, `${p.course.code}: ${p.tutor.fullName} tutoring ${p.tutee.fullName} (now ${p.rewardType === 'wallet' ? 'wallet credit' : 'voucher'})`)), 'Which pairing?');
        },
      },
      {
        name: 'rewardType',
        ask: 'Wallet credit or an extra-hours voucher?',
        extract: (text) => extractChoice(text, REWARD_TYPES),
        resolve: async (value) => (['wallet', 'extraHoursVoucher'].includes(value) ? { value, label: value === 'wallet' ? 'wallet credit' : 'an extra-hours voucher' } : { ask: 'Wallet credit or an extra-hours voucher?' }),
      },
    ],
    confirm: (params, labels) => `Reward the tutor in ${labels.pairing.split(' (now')[0]} with ${labels.rewardType} from now on?`,
    run: async ({ pairing, rewardType }) => {
      await peerTutorApi.setRewardType(pairing._id, rewardType);
      return { reply: 'Reward type updated.' };
    },
  },
  {
    id: 'upload_tutor_material',
    roles: [ADV],
    description: 'Upload course material as text so the AI model can write a practice test from it',
    match: [['upload', 'add', 'share', 'post'], ['material', 'notes', 'slides', 'revision']],
    examples: ['Upload notes for CSEN 301'],
    params: [
      courseParam(peerTutorApi.searchAllCourses, 'Which course is the material for?'),
      textParam({ name: 'title', ask: 'What is its title? For example "Week 5 revision notes".', markers: ['called', 'titled', 'title'] }),
      textParam({ name: 'topics', ask: 'Which topics does it cover? List them separated by commas.', markers: ['topics', 'covering', 'about'] }),
      textParam({ name: 'text', ask: 'Paste or say the material text. (For a PDF, use the Material & Tests page.)', markers: ['text'] }),
    ],
    confirm: (params) => `Upload "${params.title}" for ${params.course.code}, covering ${params.topics}, with ${params.text.split(/\s+/).length} words of text?`,
    run: async ({ course, title, topics, text }) => {
      await peerTutorApi.uploadMaterial({ courseId: course._id, title, topics, text });
      return { reply: 'Material uploaded. Say "generate a practice test" to have the AI model write questions from it.' };
    },
  },
  {
    id: 'generate_practice_test',
    roles: [ADV],
    description: 'Have the AI model write a practice test from uploaded material',
    match: [['generate', 'create', 'write', 'make'], ['practice test', 'test', 'quiz', 'questions']],
    examples: ['Generate a practice test'],
    params: [
      {
        name: 'material',
        ask: 'From which material?',
        extract: (text) => extractCourseCode(text),
        resolve: async (value) => {
          const { items } = await peerTutorApi.materials({ limit: 20 });
          if (!items.length) return { error: 'No material has been uploaded yet. Say "upload notes for CSEN 301" first.' };
          const options = items.map((m) => option(m, `${m.course?.code || ''} ${m.title}`.trim()));
          const hits = value ? options.filter((o) => o.value.course?.code === value) : [];
          return many(hits.length ? hits : options, 'From which material?');
        },
      },
    ],
    confirm: (params, labels) => `Ask the AI model to write a practice test from "${labels.material}"? It can take up to two minutes on the free AI service.`,
    run: async ({ material }) => {
      const job = await peerTutorApi.generateTest(material._id);
      let test = await peerTutorApi.test(job.jobId);
      for (let i = 0; i < 60 && test.status === 'generating'; i += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 2500); });
        test = await peerTutorApi.test(job.jobId);
      }
      if (test.status === 'generating') return { reply: 'The AI model is still writing it. Say "approve the practice test" in a minute to review it.' };
      if (test.status === 'failed') return { reply: `The test could not be generated: ${test.error || 'unknown error'}.` };
      const origin = test.source === 'fixture' ? 'The AI model could not be reached, so the saved backup questions were used.' : `The AI model wrote ${test.questions.length} questions.`;
      return { reply: `${job.cached ? 'This material already had a test. ' : ''}${origin} Review them on the Material & Tests page, then say "approve the practice test".`, navigate: '/peer-tutor/advisor/material' };
    },
  },
  {
    id: 'approve_practice_test',
    roles: [ADV],
    description: 'Approve a draft practice test so students can take it',
    match: [['approve', 'publish', 'accept', 'release'], ['practice test', 'test', 'quiz']],
    examples: ['Approve the practice test'],
    params: [
      {
        name: 'test',
        ask: 'Which draft test?',
        extract: (text) => extractCourseCode(text),
        resolve: async (value) => {
          const { items } = await peerTutorApi.tests({ limit: 50 });
          const drafts = items.filter((t) => t.status === 'draft');
          if (!drafts.length) return { error: 'There are no draft practice tests waiting for approval.' };
          const options = drafts.map((t) => option(t, `${t.course?.code} test from ${new Date(t.createdAt).toLocaleDateString('en-GB')}${t.source === 'fixture' ? ' (backup questions, not AI)' : ' (written by the AI model)'}`));
          const hits = value ? options.filter((o) => o.value.course?.code === value) : [];
          return many(hits.length ? hits : options, 'Which draft test?');
        },
      },
    ],
    confirm: (params, labels) => `Approve the ${labels.test}? Students will be able to take it. Check its questions on the Material & Tests page first if you have not.`,
    run: async ({ test }) => {
      await peerTutorApi.approveTest(test._id);
      return { reply: 'Practice test approved. Students can now take it.' };
    },
  },
];
