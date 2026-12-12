import { chooseExtraHoursPaymentOption } from '../../../../services/extraHoursPaymentChoiceService';
import { confirmExtraHoursNextInstallment } from '../../../../services/extraHoursDeferredInstallmentService';
import { payApprovedExtraHoursNow } from '../../../../services/extraHoursPaymentNowService';
import { getApprovedExtraHoursRequests } from '../../../../services/extraHoursRequestService';
import { downloadSettlementDocumentPdf } from '../../../../services/extraHoursReceiptConfirmationService';
import { getExtraHoursStatusHistory } from '../../../../services/extraHoursStatusHistoryService';
import { listMyExitExamRequests } from '../../../../services/exitExamService';
import { getMyAcceptedGraduationPlan } from '../../../../services/graduationPlanService';
import { getMyRoadmap } from '../../../../services/roadmapService';
import { getMySchedulingPreferences, listPreferenceTerms, saveMySchedulingPreferences } from '../../../../services/studentSchedulingPreferenceService';
import { downloadProcessedSchedulePdf, getSwapGroups } from '../../../../services/scheduleService';
import { createSlotChangeRequest, listMySlotChangeRequests, withdrawSlotChangeRequest } from '../../../../services/slotChangeService';
import { getMyAdvisor } from '../../../../services/studentService';
import { completeSwapRequest, listMySwapRequests, listOpenSwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../../../services/swapService';
import { downloadTranscriptPdf, getTranscriptYears } from '../../../../services/transcriptService';
import { getAdvisorWalletBalanceAndTransactions } from '../../../../services/view_advisor_wallet_bal_trans';
import { getMyWeeklySchedule } from '../../../../services/weeklyScheduleService';
import { extractCourseCode, extractNumber, normalize } from '../commandParser';
import { N, S, choiceParam, egp, listParam, plural, termLabel, termMatches, textParam } from './helpers';

const DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const TYPE_WORDS = { lecture: ['lecture', 'lec'], tutorial: ['tutorial', 'tut'], lab: ['lab', 'laboratory'] };
const typeIn = (text) => Object.keys(TYPE_WORDS).find((type) => TYPE_WORDS[type].some((w) => normalize(text).split(' ').includes(w)));
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

function dayFromText(text) {
  const clean = normalize(text);
  const named = DAYS.find((day) => clean.includes(day));
  if (named) return capital(named);
  const offset = clean.includes('tomorrow') ? 1 : clean.includes('today') ? 0 : null;
  if (offset === null) return null;
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString('en-GB', { weekday: 'long' });
}

/** Days named in the text ("sundays and monday" -> ['Sunday', 'Monday']). */
const daysIn = (text) => DAYS.filter((day) => new RegExp(`\\b${day}s?\\b`).test(normalize(text))).map(capital);
const splitPrefer = (text) => {
  const clean = normalize(text);
  const at = clean.search(/\bprefer|\bwant classes|\blike classes/);
  return at < 0 ? { before: clean, after: '' } : { before: clean.slice(0, at), after: clean.slice(at) };
};
const NAMED_RANGES = { morning: ['08:30', '12:00'], afternoon: ['12:00', '17:00'], early: ['08:30', '11:45'], late: ['13:45', '17:00'] };
function timeRange(text) {
  // Raw text: normalize() would drop the ":" of "8:30". A time needs ":"/"." minutes or am/pm, so years are ignored.
  const clean = String(text || '').toLowerCase();
  const times = [...clean.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/g)]
    .filter(([match, , minutes, half]) => (minutes || half) && !/\d{3}/.test(match))
    .map(([, h, m = '00', half]) => {
      let hour = Number(h);
      if (half === 'pm' && hour < 12) hour += 12;
      if (half === 'am' && hour === 12) hour = 0;
      return hour <= 23 && Number(m) <= 59 ? `${String(hour).padStart(2, '0')}:${m}` : null;
    })
    .filter(Boolean);
  if (times.length >= 2) return [times[0], times[1]];
  const named = Object.keys(NAMED_RANGES).find((word) => clean.includes(word));
  return named ? NAMED_RANGES[named] : null;
}
const daysParam = (name, ask, pick) => ({
  name,
  free: true,
  ask,
  extract: (text) => {
    // A bare list of days ("Sunday and Monday", as the AI model passes it) needs no keyword.
    const onlyDays = !normalize(text).replace(new RegExp(`\\b(${DAYS.join('|')})s?\\b|\\band\\b`, 'g'), '').trim();
    const days = daysIn(onlyDays ? text : pick(text));
    return days.length ? days : null;
  },
  resolve: async (value) => {
    if (Array.isArray(value)) return { value, label: value.join(', ') };
    if (/^(none|no|nothing|no days|skip)$/.test(normalize(value))) return { value: [], label: 'none' };
    return { ask: `${ask}` };
  },
});
const ACCEPTED_STATUS = ['Paid', 'Deferred to Next Installment'];

const sessionsOf = (weekly) => (weekly?.schedule?.week || []).flatMap((day) => (day.sessions || []).map((s) => ({ ...s, day: day.day })));
const slotLabel = (s) => `${s.courseCode} ${s.type} on ${s.day} ${s.startTime}-${s.endTime}`;

const PAYMENT_METHODS = [
  { value: 'wallet', label: 'pay now from my wallet', words: ['wallet', 'balance'] },
  { value: 'card', label: 'pay now by card', words: ['card', 'visa', 'credit', 'debit', 'mastercard', 'gateway'] },
  { value: 'installment', label: 'add it to my next installment', words: ['installment', 'instalment', 'later', 'defer', 'next payment'] },
];

const awaitingPayment = async () => (await getApprovedExtraHoursRequests()).filter((r) => r.status === 'Awaiting Payment Choice');
const extraHoursLabel = (r) => `${(r.courses || []).map((c) => c.courseCode || c.code).filter(Boolean).join(', ') || 'extra hours'} (${plural(r.totalHours, 'hour')}, ${egp(r.totalCost)})`;

export const STUDENT_ACTIONS = [
  // ---- Advising students ----
  {
    id: 'my_classes',
    roles: [S],
    description: 'Tell me which classes I have on a day of the week',
    match: [['class', 'classes', 'schedule', 'timetable', 'what do i have'], [...DAYS, 'today', 'tomorrow']],
    examples: ['What classes do I have tomorrow?'],
    params: [
      {
        name: 'day',
        ask: 'Which day?',
        extract: dayFromText,
        resolve: async (value) => (value ? { value, label: value } : { ask: 'Which day? For example Sunday, today or tomorrow.' }),
      },
    ],
    confirm: null,
    run: async ({ day }) => {
      const sessions = sessionsOf(await getMyWeeklySchedule())
        .filter((s) => s.day.toLowerCase() === day.toLowerCase())
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      if (!sessions.length) return { reply: `You have no classes on ${day}.` };
      const list = sessions.map((s) => `${s.startTime}-${s.endTime} ${s.courseCode} ${s.type}${s.room || s.location ? ` in ${s.room || s.location}` : ''}`);
      return { reply: `On ${day} you have ${plural(sessions.length, 'class')}:\n${list.join('\n')}` };
    },
  },
  {
    id: 'request_slot_change',
    roles: [S],
    description: 'Ask my advisor to change one of my lecture, tutorial or lab slots',
    match: [['change', 'move', 'switch', 'swap'], ['slot', 'lecture', 'tutorial', 'lab', 'section']],
    examples: ['Change my CSEN 301 tutorial slot'],
    params: [
      listParam({
        name: 'slot',
        ask: 'Which slot do you want to change?',
        extract: (text) => (extractCourseCode(text) || typeIn(text) ? text : null),
        load: async () => {
          const weekly = await getMyWeeklySchedule();
          if (weekly?.schedule?.status !== 'Ready for Student Review') return [];
          return sessionsOf(weekly);
        },
        label: slotLabel,
        empty: 'You can request slot changes only while your schedule is ready for your review, and it is not right now.',
        find: (slot, text) => {
          const code = extractCourseCode(text);
          const type = typeIn(text);
          return (!code || slot.courseCode === code) && (!type || slot.type === type);
        },
      }),
      textParam({ name: 'note', ask: 'What would you prefer instead? For example "a morning slot".', markers: ['to', 'because', 'prefer', 'preferably'], optional: () => true }),
    ],
    confirm: (params, labels) => `Request a change to your ${labels.slot}${params.note ? `, noting "${params.note}"` : ''}?`,
    run: async ({ slot, note }) => {
      await createSlotChangeRequest({
        courseCode: slot.courseCode,
        componentType: slot.type,
        currentSlot: { day: slot.day, startTime: slot.startTime, endTime: slot.endTime },
        preferenceNote: note || undefined,
      });
      return { reply: 'Slot change requested. Your advisor and the coordinator can now review it.', navigate: '/slot-changes' };
    },
  },
  {
    id: 'withdraw_slot_change',
    roles: [S],
    description: 'Withdraw one of my pending slot change requests',
    match: [['withdraw', 'cancel', 'take back', 'remove'], ['slot']],
    examples: ['Withdraw my slot change request'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which request should I withdraw?',
        extract: (text) => extractCourseCode(text),
        load: async () => ((await listMySlotChangeRequests()).data || []).filter((r) => r.status === 'Pending'),
        label: (r) => `${r.courseCode} ${r.componentType}`,
        empty: 'You have no pending slot change requests.',
        find: (r, code) => r.courseCode === code,
      }),
    ],
    confirm: (params, labels) => `Withdraw your change request for ${labels.request}?`,
    run: async ({ request }) => {
      await withdrawSlotChangeRequest(request.id);
      return { reply: 'Slot change request withdrawn.', navigate: '/slot-changes' };
    },
  },
  {
    id: 'pay_extra_hours',
    roles: [S],
    description: 'Pay for approved extra credit hours from my wallet, by card, or add them to my next installment',
    match: [['pay', 'settle', 'installment', 'instalment', 'defer'], ['extra hour', 'extra-hour', 'extra credit', 'hours', 'installment', 'instalment', 'wallet', 'card']],
    examples: ['Pay my extra hours from my wallet'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which approved extra-hours request?',
        extract: (text) => extractCourseCode(text),
        load: awaitingPayment,
        label: extraHoursLabel,
        empty: 'You have no approved extra-hours requests waiting for payment.',
        find: (r, code) => (r.courses || []).some((c) => (c.courseCode || c.code) === code),
      }),
      choiceParam({ name: 'method', ask: 'How would you like to pay: from your wallet, by card, or added to your next installment?', choices: PAYMENT_METHODS }),
    ],
    confirm: ({ request, method }, labels) => {
      if (method === 'card') return null;
      if (method === 'wallet') return `Pay ${egp(request.totalCost)} for ${labels.request} from your wallet now?`;
      return `Add ${egp(request.totalCost)} for ${labels.request} to your next university installment? This cannot be changed afterwards.`;
    },
    run: async ({ request, method }) => {
      const option = method === 'installment' ? 'next_installment' : 'pay_now';
      if (request.settlementOption !== option) await chooseExtraHoursPaymentOption(request.id, option);
      if (method === 'card') {
        // Card details are never collected by chat or voice.
        return { reply: 'For your security I do not take card details in chat. I opened the checkout: enter your card there and press Pay.', navigate: '/extra-hours' };
      }
      if (method === 'installment') {
        await confirmExtraHoursNextInstallment(request.id);
        return { reply: 'Done. The amount will be added to your next university installment.', navigate: '/extra-hours' };
      }
      const result = await payApprovedExtraHoursNow(request.id, { method: 'wallet' });
      const reference = result?.payment?.reference || result?.reference;
      return { reply: `Paid from your wallet.${reference ? ` Reference ${reference}.` : ''}`, navigate: '/extra-hours' };
    },
  },
  {
    id: 'wallet_balance',
    roles: [S, N],
    description: 'Tell me my wallet balance',
    match: [['wallet', 'balance', 'how much money']],
    examples: ['What is my wallet balance?'],
    params: [],
    confirm: null,
    run: async () => {
      const wallet = await getAdvisorWalletBalanceAndTransactions();
      return { reply: `Your wallet balance is ${egp(wallet?.balance)}.` };
    },
  },
  {
    id: 'my_advisor',
    roles: [S],
    description: 'Tell me who my academic advisor is',
    match: [['who', 'my advisor', 'contact'], ['advisor']],
    examples: ['Who is my advisor?'],
    params: [],
    confirm: null,
    run: async () => {
      const advisor = (await getMyAdvisor())?.data?.advisor;
      return { reply: advisor ? `Your advisor is ${advisor.fullName} (${advisor.email}).` : 'You do not have an advisor assigned yet.' };
    },
  },
  {
    id: 'download_transcript',
    roles: [S],
    description: 'Download my transcript as a PDF for an academic year',
    match: [['download', 'get', 'export', 'save', 'print'], ['transcript']],
    examples: ['Download my transcript'],
    params: [
      listParam({
        name: 'year',
        ask: 'Which academic year?',
        extract: (text) => (/\d{4}/.exec(text) ? text : null),
        load: async (ctx) => getTranscriptYears(ctx.userId),
        label: (year) => year,
        empty: 'You do not have any transcript years yet.',
        find: (year, text) => text.includes(year) || year.split('/').some((part) => text.includes(part)),
      }),
    ],
    confirm: null,
    run: async ({ year }, ctx) => {
      await downloadTranscriptPdf(ctx.userId, year);
      return { reply: `Your ${year} transcript is downloading.` };
    },
  },
  {
    id: 'add_scheduling_preference',
    roles: [S],
    description: 'Add a scheduling preference for next term: days off, preferred days and preferred times',
    match: [['want', 'prefer', 'add', 'set', 'save', 'update', 'change', 'like', 'my'], ['days off', 'day off', 'preference', 'preferred', 'off', 'mornings', 'afternoons']],
    examples: ['I want Sundays off next term'],
    params: [
      listParam({
        name: 'term',
        ask: 'For which term?',
        extract: (text) => (/\d{4}|spring|summer|winter|fall/i.test(text) ? text : null),
        load: async () => ((await listPreferenceTerms())?.data || []).filter((t) => t.isOpen),
        label: termLabel,
        empty: 'Scheduling preferences are closed: no term is open for preferences right now.',
        find: termMatches,
      }),
      daysParam('daysOff', 'Which days would you like off? Say the days, or "none".', (text) => (/\boff\b|free day/.test(normalize(text)) ? splitPrefer(text).before : '')),
      daysParam('preferredDays', 'Which days do you prefer to have classes? Say the days, or "none".', (text) => splitPrefer(text).after),
      {
        name: 'range',
        free: true,
        when: (params) => params.preferredDays.length > 0,
        ask: 'Which time range do you prefer on those days? For example "8:30 to 13:00", "mornings" or "afternoons".',
        extract: (text) => timeRange(text),
        resolve: async (value) => (Array.isArray(value) && value[0] < value[1]
          ? { value, label: `${value[0]}-${value[1]}` }
          : { ask: 'Please say a start and end time, for example "8:30 to 13:00".' }),
      },
    ],
    prepare: async (params) => {
      const clash = params.preferredDays.find((day) => params.daysOff.includes(day));
      if (clash) return { stop: `${clash} cannot be both a preferred day and a day off. Please say it again.` };
      if (!params.preferredDays.length && !params.daysOff.length) return { stop: 'That preference is empty, so I did not add anything.' };
      params.existing = (await getMySchedulingPreferences(params.term._id))?.data?.preferences || [];
      return {};
    },
    confirm: (params, labels) => {
      const parts = [];
      if (params.daysOff.length) parts.push(`days off: ${labels.daysOff}`);
      if (params.preferredDays.length) parts.push(`classes on ${labels.preferredDays}, ${labels.range}`);
      return `Add this ${labels.term} preference as priority ${params.existing.length + 1}: ${parts.join('; ')}?`;
    },
    run: async ({ term, daysOff, preferredDays, range, existing }) => {
      const toBody = (p, index) => ({
        priority: index + 1,
        preferredDays: p.preferredDays || [],
        avoidedDays: p.avoidedDays || [],
        preferredTimeRanges: p.preferredTimeRanges || [],
        avoidedTimeRanges: p.avoidedTimeRanges || [],
        preferredGroups: p.preferredGroups || [],
        desiredDaysOff: p.desiredDaysOff || [],
        note: p.note || '',
      });
      const added = { preferredDays, desiredDaysOff: daysOff, preferredTimeRanges: preferredDays.length ? [{ start: range[0], end: range[1] }] : [] };
      await saveMySchedulingPreferences(term._id, [...existing, added].map(toBody));
      return { reply: 'Preference saved. Your advisor sees it when building your schedule.', navigate: '/preferences' };
    },
  },
  {
    id: 'download_payment_receipt',
    roles: [S],
    description: 'Download the receipt or installment confirmation of a settled extra-hours payment',
    match: [['download', 'get', 'save', 'print', 'show'], ['receipt', 'payment confirmation', 'installment confirmation', 'proof of payment']],
    examples: ['Download my payment receipt'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which payment?',
        extract: (text) => extractCourseCode(text),
        load: async () => (await getApprovedExtraHoursRequests()).filter((r) => ACCEPTED_STATUS.includes(r.status) || ['paid', 'deferred'].includes(r.settlementStatus)),
        label: (r) => `${extraHoursLabel(r)}, ${r.status}`,
        empty: 'You have no paid or deferred extra-hours charges with a receipt.',
        find: (r, code) => (r.courses || []).some((c) => (c.courseCode || c.code) === code),
      }),
    ],
    confirm: null,
    run: async ({ request }) => {
      await downloadSettlementDocumentPdf(request.id, `extra-hours-${request.status === 'Paid' ? 'receipt' : 'installment-confirmation'}.pdf`);
      return { reply: 'Your document is downloading.' };
    },
  },
  {
    id: 'extra_hours_status',
    roles: [S],
    description: 'Tell me the status of my extra-hours requests',
    match: [['status', 'where is', 'what happened', 'update on', 'any news'], ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['What is the status of my extra hours request?'],
    params: [],
    confirm: null,
    run: async () => {
      const requests = await getExtraHoursStatusHistory();
      if (!requests?.length) return { reply: 'You have no extra-hours requests.' };
      const lines = requests.slice(0, 5).map((r) => `${r.termLabel}: ${plural(r.totalHours, 'hour')}, ${egp(r.totalCost)}, ${r.currentStatus}${r.coordinatorNote ? ` (note: ${r.coordinatorNote})` : ''}`);
      return { reply: `Your extra-hours requests:\n${lines.join('\n')}` };
    },
  },
  {
    id: 'my_progress',
    roles: [S],
    description: 'Tell me my degree progress, GPA and standing',
    match: [['progress', 'how far', 'how many hours', 'gpa', 'standing', 'graduate', 'remaining']],
    examples: ['How far am I from graduating?'],
    params: [],
    confirm: null,
    run: async () => {
      const { student } = await getMyRoadmap();
      return { reply: `You have completed ${student.completedHours} of ${student.totalHours} credit hours (${student.percentProgress}%), with ${student.remainingCoursesCount} courses remaining and ${student.inProgressCoursesCount} in progress. Your GPA is ${student.gpa} and you are in ${student.standing}.` };
    },
  },
  {
    id: 'my_graduation_plan',
    roles: [S],
    description: 'Tell me about my accepted graduation plan',
    match: [['my', 'show', 'what is', 'read'], ['graduation plan', 'grad plan']],
    examples: ['What is my graduation plan?'],
    params: [],
    confirm: null,
    run: async () => {
      try {
        const plan = await getMyAcceptedGraduationPlan();
        const terms = plan?.terms?.length ? ` It covers ${plural(plan.terms.length, 'term')}.` : '';
        return { reply: `You have an accepted graduation plan.${terms} I opened it so you can see each term's courses.`, navigate: '/my-graduation-plan' };
      } catch (error) {
        if (error?.response?.status === 404) return { reply: 'You do not have an accepted graduation plan yet. Your advisor builds it and the coordinator accepts it.' };
        throw error;
      }
    },
  },
  {
    id: 'my_exit_exams',
    roles: [S],
    description: 'Tell me about my exit exam requests',
    match: [['my', 'status', 'show', 'any'], ['exit exam', 'exit-exam']],
    examples: ['What is the status of my exit exam?'],
    params: [],
    confirm: null,
    run: async () => {
      const requests = await listMyExitExamRequests();
      if (!requests?.length) return { reply: 'You have no exit exam requests.' };
      return { reply: requests.map((r) => `${r.course?.code || 'Course'}: ${r.status}${r.responseNote ? ` (${r.responseNote})` : ''}`).join('\n') };
    },
  },

  // ---- Both kinds of student ----
  {
    id: 'download_schedule',
    roles: [S, N],
    description: 'Download my processed class schedule as a PDF',
    match: [['download', 'export', 'save', 'print', 'pdf'], ['schedule', 'timetable']],
    examples: ['Download my schedule as a PDF'],
    params: [],
    confirm: null,
    run: async () => {
      await downloadProcessedSchedulePdf();
      return { reply: 'Your schedule PDF is downloading.' };
    },
  },

  // ---- Normal students: group swaps ----
  {
    id: 'submit_swap_request',
    roles: [N],
    description: 'Ask to swap into another group (posts a swap request other students can complete)',
    match: [['swap', 'switch', 'move', 'change', 'transfer'], ['group']],
    examples: ['Request a swap to group 7'],
    params: [
      listParam({
        name: 'group',
        ask: 'Which group do you want to move into?',
        extract: (text) => extractNumber(text),
        load: async () => (await getSwapGroups())?.data?.eligibleGroups || [],
        label: (g) => `Group ${g.groupNumber}`,
        empty: 'There are no groups you can swap into right now.',
        find: (g, number) => String(g.groupNumber) === String(number).trim(),
      }),
    ],
    confirm: (params, labels) => `Post a swap request to move into ${labels.group}? Students there will be able to complete it.`,
    run: async ({ group }) => {
      await submitSwapRequest([group.groupNumber]);
      return { reply: `Swap request posted for group ${group.groupNumber}.`, navigate: '/swap-requests' };
    },
  },
  {
    id: 'complete_swap_request',
    roles: [N],
    description: 'Accept an open swap request from another student, exchanging our groups',
    match: [['accept', 'complete', 'take'], ['swap']],
    examples: ['Accept an open swap request'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which swap should I complete?',
        extract: (text) => extractNumber(text),
        load: async () => (await listOpenSwapRequests())?.data || [],
        label: (r) => `move into group ${r.requesterGroupNumber}`,
        empty: 'There are no open swap requests you can complete.',
        find: (r, number) => String(r.requesterGroupNumber) === String(number).trim(),
      }),
    ],
    confirm: (params, labels) => `Complete this swap and ${labels.request}? Your schedule will change right away.`,
    run: async ({ request }) => {
      const res = await completeSwapRequest(request.id);
      return { reply: `Swap completed. You are now in group ${res?.data?.yourNewGroupNumber ?? request.requesterGroupNumber}.`, navigate: '/swap-requests' };
    },
  },
  {
    id: 'withdraw_swap_request',
    roles: [N],
    description: 'Withdraw my open group swap request',
    match: [['withdraw', 'cancel', 'take back', 'remove'], ['swap']],
    examples: ['Withdraw my swap request'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which request should I withdraw?',
        load: async () => ((await listMySwapRequests())?.data || []).filter((r) => r.role === 'requester' && r.status === 'Open'),
        label: (r) => `to group ${r.desiredGroups.map((g) => g.groupNumber).join(', ')}`,
        empty: 'You have no open swap request to withdraw.',
      }),
    ],
    confirm: (params, labels) => `Withdraw your swap request ${labels.request}? Other students will no longer see it.`,
    run: async ({ request }) => {
      await withdrawSwapRequest(request.id);
      return { reply: 'Your swap request is withdrawn.', navigate: '/swap-requests' };
    },
  },
];
