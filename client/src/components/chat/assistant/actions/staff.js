import { apiClient } from '../../../../services/apiClient';
import { addAdvisor, isGucEmail, listAdvisors, removeAdvisor } from '../../../../services/advisorService';
import { decideExtraHoursRequest, getCoordinatorExtraHoursRequests } from '../../../../services/extraHoursRequestService';
import { cancelUnpaidDeferredExtraHoursCharge, getReversibleFinancialRecords, refundPaidExtraHoursCharge } from '../../../../services/extraHoursReversalService';
import { getAdvisorExtraHoursRequests, withdrawExtraHoursRequest } from '../../../../services/extraHoursWithdrawService';
import { acceptGraduationPlan, listSubmittedGraduationPlans, rejectGraduationPlan } from '../../../../services/graduationPlanService';
import { approveExitExam, deleteGraduationPlan, listAllExitExams, listGraduationPlans, rejectExitExam, submitGraduationPlan } from '../../../../services/graduationService';
import { approveRemovalRequest, listAllRemovalRequests, rejectRemovalRequest } from '../../../../services/mandatoryRemovalService';
import { assignStudent, listEligibleStudents, listTemplates } from '../../../../services/scheduleTemplateService';
import { markScheduleReady, processSchedule, reopenSchedule } from '../../../../services/scheduleWorkflowService';
import { decideSlotChangeRequest, getSlotAlternatives, getSlotChangeRequests } from '../../../../services/slotChangeRequestService';
import { assignAdvisor } from '../../../../services/studentService';
import { extractCourseCode, extractEmail, extractNumber, extractStudentId } from '../commandParser';
import {
  ADM, ADV, CO, decisionParam, decisionWords, egp, guide, listParam, mentions, plural, studentParam, termLabel, textParam, title,
} from './helpers';

const studentName = (s) => (typeof s === 'string' ? s : s?.fullName) || 'Unknown student';
const studentTag = (s, fallbackId) => `${studentName(s)} (${s?.studentId || fallbackId || 'no ID'})`;

/** Finds a request by student ID, course code or student name in the user's words. */
const findRequest = (studentOf, courseOf = () => null) => (item, text) => {
  const student = studentOf(item) || {};
  const id = extractStudentId(text);
  if (id) return student.studentId === id;
  const code = extractCourseCode(text);
  if (code) return courseOf(item) === code;
  return mentions(text, studentName(student));
};

/** A required response note for a decision. */
const noteParam = (optionalWhenApproving = false) => textParam({
  name: 'note',
  ask: 'What response note should go with this decision?',
  optional: (params) => optionalWhenApproving && params.decision === 'approve',
});

const workflow = (id, verb, call, description, extra = {}) => ({
  id,
  roles: [ADV, CO],
  description,
  match: extra.match,
  examples: extra.examples,
  params: [studentParam(), ...(extra.params || [])],
  confirm: (params, labels) => extra.confirm(params, labels),
  run: async (params) => {
    await call(params);
    return { reply: `${verb} for ${studentTag(params.student)}.`, navigate: `/schedule-validation/${encodeURIComponent(params.student.studentId)}` };
  },
});

export const STAFF_ACTIONS = [
  // ---- Advisors and coordinators: schedule workflow ----
  workflow('mark_schedule_ready', 'Schedule marked ready for student review', ({ student }) => markScheduleReady(student.studentId),
    'Mark a student\'s draft schedule as ready for the student to review', {
      match: [['mark', 'set', 'make'], ['ready', 'as ready', 'ready for review'], ['schedule', 'draft']],
      examples: ['Mark the schedule of 49-10005 as ready'],
      confirm: (p, labels) => `Mark the draft schedule of ${labels.student} as ready for their review?`,
    }),
  workflow('process_schedule', 'Schedule processed', ({ student }) => processSchedule(student.studentId),
    'Process (finalise) a student\'s schedule after their review', {
      match: [['process', 'finalise', 'finalize'], ['schedule', 'draft']],
      examples: ['Process the schedule of 49-10005'],
      confirm: (p, labels) => `Process the schedule of ${labels.student}? It becomes their final schedule.`,
    }),
  workflow('reopen_schedule', 'Schedule reopened', ({ student, note }) => reopenSchedule(student.studentId, note),
    'Reopen a student\'s processed or ready schedule for changes', {
      match: [['reopen', 're-open', 'unlock', 'open again'], ['schedule', 'draft']],
      examples: ['Reopen the schedule of 49-10005 because a course was cancelled'],
      params: [textParam({ name: 'note', ask: 'Why are you reopening it? The reason is recorded.' })],
      confirm: (p, labels) => `Reopen the schedule of ${labels.student} because "${p.note}"? It is hidden from the student until marked ready again.`,
    }),
  {
    id: 'decide_slot_change',
    roles: [ADV, CO],
    description: 'Approve or reject a student\'s slot change request',
    match: [decisionWords, ['slot']],
    examples: ['Approve the slot change request of 49-10005'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which slot change request?',
        extract: (text) => extractStudentId(text) || extractCourseCode(text),
        load: async () => ((await getSlotChangeRequests())?.data?.requests || []).filter((r) => r.status === 'Pending'),
        label: (r) => `${r.fullName} (${r.studentId}): ${r.courseCode} ${r.componentType}`,
        empty: 'There are no pending slot change requests.',
        find: findRequest((r) => ({ fullName: r.fullName, studentId: r.studentId }), (r) => r.courseCode),
      }),
      decisionParam(),
      listParam({
        name: 'replacement',
        when: (params) => params.decision === 'approve',
        ask: 'Which replacement slot should the student get?',
        extract: (text) => (/group|\d/.test(text) ? text : null),
        load: async (ctx, { request }) => ((await getSlotAlternatives(request.id))?.data?.alternatives || [])
          .filter((slot) => !slot.clash && (slot.seatsRemaining === null || slot.seatsRemaining === undefined || slot.seatsRemaining > 0)),
        label: (slot) => `Group ${slot.groupNumber}, ${slot.day} ${slot.startTime}-${slot.endTime}${slot.location ? ` in ${slot.location}` : ''}`,
        empty: 'There is no clash-free replacement slot with free seats, so it cannot be approved. You can reject it instead.',
        find: (slot, text) => String(extractNumber(text)) === String(slot.groupNumber).replace(/\D/g, '') || mentions(text, slot.day),
      }),
      noteParam(true),
    ],
    confirm: ({ decision, note }, labels) => `${title(decision)} the request of ${labels.request}${labels.replacement ? `, moving them to ${labels.replacement}` : ''}${note ? ` with the note "${note}"` : ''}?`,
    run: async ({ request, decision, note, replacement }) => {
      await decideSlotChangeRequest(request.id, decision, note, replacement?.id);
      return { reply: `Slot change request ${decision === 'approve' ? 'approved' : 'rejected'}. The student was notified.` };
    },
  },
  ...[
    ['check_schedule', 'Open a student\'s schedule validation page', [['check', 'validate', 'review', 'open', 'show'], ['schedule', 'validation']], '/schedule-validation', 'I opened the schedule check', 'Check the schedule of 49-10005'],
    ['select_draft_courses', 'Choose or change the courses in a student\'s draft schedule', [['select', 'choose', 'add', 'pick', 'edit', 'change'], ['draft', 'courses for', 'mandatory', 'bachelor']], '/draft-courses', 'Courses are picked from the offered list, so I opened the draft course selection', 'Select the draft courses for 49-10005'],
    ['manage_slots', 'Assign or change a student\'s lecture, tutorial and lab slots', [['assign', 'manage', 'set', 'edit'], ['slots', 'slot for', 'slot of', 'groups for']], '/slot-management', 'Slots are picked from a timetable, so I opened slot management', 'Manage the slots of 49-10005'],
  ].map(([id, description, match, base, opening, example]) => guide({
    id,
    roles: [ADV, CO],
    description,
    match,
    examples: [example],
    params: [studentParam()],
    to: ({ student }) => `${base}/${encodeURIComponent(student.studentId)}`,
    reply: ({ student }) => `${opening} for ${studentTag(student)}.`,
  })),

  // ---- Advisors ----
  {
    id: 'withdraw_extra_hours_request',
    roles: [ADV],
    description: 'Withdraw an extra-hours request I submitted, before coordinator approval',
    match: [['withdraw', 'cancel', 'take back'], ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['Withdraw the extra hours request for 58-90001'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which student\'s request should I withdraw?',
        extract: (text) => extractStudentId(text),
        load: async () => (await getAdvisorExtraHoursRequests()).filter((r) => r.canWithdraw),
        label: (r) => studentTag(r.student),
        empty: 'You have no extra-hours requests that can still be withdrawn.',
        find: findRequest((r) => r.student),
      }),
    ],
    confirm: (params, labels) => `Withdraw the extra-hours request for ${labels.request}?`,
    run: async ({ request }) => {
      await withdrawExtraHoursRequest(request.id);
      return { reply: 'The extra-hours request is withdrawn.' };
    },
  },
  guide({
    id: 'request_extra_hours',
    roles: [ADV],
    description: 'Request extra credit hours for one of my students',
    match: [['request', 'submit', 'ask for', 'apply for', 'new'], ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['Request extra hours for 49-10005'],
    params: [studentParam()],
    to: ({ student }) => `/extra-hours/request/${encodeURIComponent(student.studentId)}`,
    reply: ({ student }) => `I opened the extra-hours request for ${studentTag(student)}. It checks their eligibility; tick the courses and press Submit.`,
  }),
  ...[
    ['submit_graduation_plan', 'Submit', 'submit', ['submit', 'send'], submitGraduationPlan, 'submitted to the coordinator'],
    ['delete_graduation_plan', 'Delete', 'delete', ['delete', 'remove', 'discard'], deleteGraduationPlan, 'deleted'],
  ].map(([id, verb, word, words, call, done]) => ({
    id,
    roles: [ADV],
    description: `${verb} a draft graduation plan`,
    match: [words, ['graduation plan', 'grad plan', 'plan']],
    examples: [`${verb} the graduation plan of 49-10005`],
    params: [
      listParam({
        name: 'plan',
        ask: `Which draft plan should I ${word}?`,
        extract: (text) => extractStudentId(text),
        load: async () => ((await listGraduationPlans({ status: 'Draft' }))?.data?.plans || []).filter((p) => p.status === 'Draft'),
        label: (p) => `${studentTag(p.student)}${p.updatedAt ? `, edited ${new Date(p.updatedAt).toLocaleDateString('en-GB')}` : ''}`,
        empty: 'You have no draft graduation plans.',
        find: findRequest((p) => p.student),
      }),
    ],
    confirm: (params, labels) => `${verb} the draft graduation plan of ${labels.plan}?${word === 'delete' ? ' This cannot be undone.' : ''}`,
    run: async ({ plan }) => {
      await call(plan.id);
      return { reply: `Graduation plan ${done}.`, navigate: '/graduation' };
    },
  })),
  guide({
    id: 'create_graduation_plan',
    roles: [ADV],
    description: 'Create or edit a graduation plan, or request an exit exam for a course with no offering',
    match: [['create', 'new', 'make', 'build', 'edit', 'request'], ['graduation plan', 'grad plan', 'exit exam']],
    examples: ['Create a graduation plan'],
    to: '/graduation/new',
    reply: 'Graduation plans are built term by term, so I opened the plan builder. Exit exams are also requested there, for courses with no published offering.',
  }),
  guide({
    id: 'request_course_removal',
    roles: [ADV],
    description: 'Request removing or deferring a mandatory course for a student',
    match: [['remove', 'removal', 'defer', 'deferral', 'drop'], ['mandatory', 'course for', 'course of']],
    examples: ['Request a mandatory course removal'],
    to: '/advisors/courses',
    reply: 'I opened the failed and unattended courses list: press "Request removal" next to the course and pick the reason.',
  }),

  // ---- Coordinators ----
  ...[['add', 'add_advisor', ['add', 'create', 'register', 'invite'], addAdvisor, 'Add'],
    ['remove', 'remove_advisor', ['remove', 'delete'], removeAdvisor, 'Remove']].map(([verb, id, words, call, name]) => ({
    id,
    roles: [CO],
    description: `${name} an advisor to the advising system by their GUC email`,
    match: [words, ['advisor']],
    examples: [`${name} advisor someone@guc.edu.eg`],
    params: [
      {
        name: 'email',
        ask: 'What is the advisor\'s GUC email address?',
        extract: (text) => extractEmail(text),
        resolve: async (value) => (isGucEmail(value) ? { value, label: value } : { ask: 'Please give a GUC email address, ending in guc.edu.eg.' }),
      },
    ],
    confirm: ({ email }) => `${name} ${email} ${verb === 'add' ? 'to' : 'from'} the advising system?`,
    run: async ({ email }) => {
      const result = await call(email);
      return { reply: result?.message || `${email} was ${verb === 'add' ? 'added' : 'removed'}.` };
    },
  })),
  {
    id: 'assign_advisor',
    roles: [CO],
    description: 'Assign or change the advisor of a student',
    match: [['assign', 'change', 'reassign', 'set', 'give'], ['advisor']],
    examples: ['Assign advisor@guc.edu.eg to 49-10005'],
    params: [
      studentParam(),
      listParam({
        name: 'advisor',
        ask: 'Which advisor? Say their name or email.',
        extract: (text) => extractEmail(text),
        load: async () => ((await listAdvisors())?.data || []).filter((a) => a.advisingStatus !== 'removed' && !a.removedAt),
        label: (a) => `${a.fullName} (${a.email})`,
        empty: 'There are no active advisors.',
        find: (a, text) => a.email === extractEmail(text) || mentions(text, a.fullName),
      }),
    ],
    confirm: (params, labels) => `Assign ${labels.advisor} as the advisor of ${labels.student}?`,
    run: async ({ student, advisor }) => {
      await assignAdvisor(student.id, { advisorId: advisor._id || advisor.id, advisorEmail: advisor.email });
      return { reply: `${advisor.fullName} is now the advisor of ${student.fullName}.` };
    },
  },
  {
    id: 'decide_extra_hours',
    roles: [CO, ADM],
    description: 'Approve or reject a pending extra-hours request',
    match: [decisionWords, ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['Approve the extra hours request of 49-10005'],
    params: [
      listParam({
        name: 'request',
        ask: 'Which extra-hours request?',
        extract: (text) => extractStudentId(text),
        load: async () => (await getCoordinatorExtraHoursRequests())
          .filter((r) => String(r.coordinatorDecision || 'pending').toLowerCase() === 'pending' && !/withdrawn/i.test(r.status || '')),
        label: (r) => `${studentTag(r.student, r.studentId)}: ${plural(r.totalHours, 'hour')}`,
        empty: 'There are no pending extra-hours requests.',
        find: findRequest((r) => ({ ...(typeof r.student === 'object' ? r.student : { fullName: r.student }), studentId: r.studentId || r.student?.studentId })),
      }),
      decisionParam(),
      noteParam(true),
    ],
    confirm: ({ decision, note }, labels) => `${title(decision)} the extra-hours request of ${labels.request}${note ? ` with the note "${note}"` : ''}?`,
    run: async ({ request, decision, note }) => {
      await decideExtraHoursRequest(request.id || request._id, { decision: decision === 'approve' ? 'Approved' : 'Rejected', responseNote: note });
      return { reply: `Extra-hours request ${decision === 'approve' ? 'approved' : 'rejected'}. The advisor and student were notified.` };
    },
  },
  ...[
    ['refund_extra_hours', 'Refund', 'refund', ['refund', 'reimburse', 'give back'], (r) => r.canRefund, refundPaidExtraHoursCharge,
      'Refund a paid extra-hours charge of a cancelled request to the student\'s wallet', 'Refunded paid extra-hours charge for cancelled request.'],
    ['cancel_deferred_charge', 'Cancel', 'cancel', ['cancel', 'void', 'waive'], (r) => r.canCancelDeferred, cancelUnpaidDeferredExtraHoursCharge,
      'Cancel an unpaid extra-hours charge deferred to the next installment', 'Cancelled unpaid deferred charge from next installment.'],
  ].map(([id, verb, word, words, eligible, call, description, defaultReason]) => ({
    id,
    roles: [CO, ADM],
    description,
    match: [words, word === 'refund' ? ['charge', 'payment', 'extra hour', 'extra-hour', 'money'] : ['deferred', 'installment', 'instalment', 'unpaid']],
    examples: [word === 'refund' ? 'Refund the extra hours payment of 49-10005' : 'Cancel the deferred charge of 49-10005'],
    params: [
      listParam({
        name: 'record',
        ask: `Which charge should I ${word}?`,
        extract: (text) => extractStudentId(text),
        load: async () => (await getReversibleFinancialRecords()).filter(eligible),
        label: (r) => `${studentTag(r.student)}: ${egp(r.amount)}${r.reference ? `, ${r.reference}` : ''}`,
        empty: `There are no charges that can be ${word === 'refund' ? 'refunded' : 'cancelled'} right now.`,
        find: findRequest((r) => r.student),
      }),
      textParam({ name: 'reason', ask: 'What is the reason? It is recorded with the reversal.', optional: () => true }),
    ],
    confirm: (params, labels) => `${verb} ${labels.record}? ${word === 'refund' ? 'The money goes back to the student\'s wallet and the extra hours are revoked.' : 'The amount is removed from the next installment.'}`,
    run: async ({ record, reason }) => {
      await call(record.id, reason || defaultReason);
      return { reply: `${word === 'refund' ? 'Refund' : 'Cancellation'} done for ${studentName(record.student)}.` };
    },
  })),
  ...[
    {
      id: 'decide_graduation_plan',
      what: 'graduation plan',
      match: ['graduation plan', 'grad plan'],
      load: async () => ((await listSubmittedGraduationPlans())?.data?.plans || []).filter((p) => !p.status || p.status === 'Submitted'),
      label: (p) => studentTag(p.student),
      student: (p) => p.student,
      course: () => null,
      call: (id, decision, note) => (decision === 'approve' ? acceptGraduationPlan(id, note) : rejectGraduationPlan(id, note)),
    },
    {
      id: 'decide_exit_exam',
      what: 'exit exam request',
      match: ['exit exam', 'exit-exam'],
      load: async () => ((await listAllExitExams({ status: 'Pending' }))?.data?.requests || []).filter((r) => r.status === 'Pending'),
      label: (r) => `${studentTag(r.student)}: ${r.course?.code}`,
      student: (r) => r.student,
      course: (r) => r.course?.code,
      call: (id, decision, note) => (decision === 'approve' ? approveExitExam(id, note) : rejectExitExam(id, note)),
    },
    {
      id: 'decide_removal_request',
      what: 'course removal request',
      match: ['removal', 'deferral', 'remove request'],
      load: async () => ((await listAllRemovalRequests({ status: 'Pending' }))?.data?.requests || []).filter((r) => r.status === 'Pending'),
      label: (r) => `${studentTag(r.student)}: ${r.course?.code} (${r.category})`,
      student: (r) => r.student,
      course: (r) => r.course?.code,
      call: (id, decision, note) => (decision === 'approve' ? approveRemovalRequest(id, note) : rejectRemovalRequest(id, note)),
    },
  ].map((kind) => ({
    id: kind.id,
    roles: [CO],
    description: `Approve or reject a submitted ${kind.what}`,
    match: [decisionWords, kind.match],
    examples: [`Approve the ${kind.what} of 49-10005`],
    params: [
      listParam({
        name: 'request',
        ask: `Which ${kind.what}?`,
        extract: (text) => extractStudentId(text) || extractCourseCode(text),
        load: kind.load,
        label: kind.label,
        empty: `There are no ${kind.what}s waiting for a decision.`,
        find: findRequest(kind.student, kind.course),
      }),
      decisionParam(),
      noteParam(false),
    ],
    confirm: ({ decision, note }, labels) => `${title(decision)} the ${kind.what} of ${labels.request} with the note "${note}"?`,
    run: async ({ request, decision, note }) => {
      await kind.call(request.id, decision, note);
      return { reply: `${title(kind.what)} ${decision === 'approve' ? 'approved' : 'rejected'}. The advisor was notified.` };
    },
  })),
  {
    id: 'assign_student_to_group',
    roles: [CO],
    description: 'Assign a normal student to a standard schedule group (template)',
    match: [['assign', 'put', 'move', 'add'], ['group', 'template']],
    examples: ['Assign a student to group 71'],
    params: [
      listParam({
        name: 'template',
        ask: 'Which group?',
        extract: (text) => extractNumber(text),
        load: async () => listTemplates(),
        label: (t) => `${t.major} semester ${t.semester}, group ${t.groupNumber} (${termLabel(t.term)})`,
        empty: 'There are no schedule groups yet.',
        find: (t, number) => String(t.groupNumber) === String(number).trim(),
      }),
      listParam({
        name: 'student',
        ask: 'Which student? Say their name or ID.',
        load: async (ctx, { template }) => listEligibleStudents(template._id),
        label: (s) => `${s.fullName}${s.studentId ? ` (${s.studentId})` : ''}${s.currentGroup ? `, now in group ${s.currentGroup.groupNumber}` : ''}`,
        empty: 'No students are eligible for this group.',
        find: (s, text) => s.studentId === extractStudentId(text) || mentions(text, s.fullName),
        limit: 6,
      }),
    ],
    confirm: (params, labels) => `Put ${labels.student} in ${labels.template}?`,
    run: async ({ template, student }) => {
      await assignStudent(template._id, student._id);
      return { reply: `${student.fullName} is now in group ${template.groupNumber}.` };
    },
  },
  guide({
    id: 'create_schedule_group',
    roles: [CO],
    description: 'Create or edit a standard schedule group (template)',
    match: [['create', 'new', 'make', 'edit'], ['group', 'template']],
    examples: ['Create a new schedule group'],
    to: '/catalogue/templates/new',
    reply: 'Groups are built from offered slots, so I opened the group builder.',
  }),
  {
    id: 'send_deadline_reminders',
    roles: [CO, ADM],
    description: 'Send the advising deadline reminders now',
    match: [['send', 'run', 'trigger', 'check'], ['reminder', 'deadline']],
    examples: ['Send the advising deadline reminders'],
    params: [],
    confirm: () => 'Check the advising deadlines and send reminders to advisors with unfinished schedules now?',
    run: async () => {
      const { data } = await apiClient.post('/reminders/check-advising-deadline');
      return { reply: data?.message || 'Advising deadline reminders checked.' };
    },
  },
];
