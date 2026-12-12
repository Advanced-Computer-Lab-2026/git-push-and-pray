import { apiClient } from '../../../../services/apiClient';
import { addAdvisor, isGucEmail, listAdvisors, removeAdvisor } from '../../../../services/advisorService';
import { courseService } from '../../../../services/courseService';
import {
  decideExtraHoursRequest, getCoordinatorExtraHoursRequests, getStudentExtraHoursEligibility, submitExtraHoursRequest,
} from '../../../../services/extraHoursRequestService';
import { getStudentGraduationStatus, requestExitExam } from '../../../../services/graduationService';
import { addNonMandatoryCourse, getDraftCourseSelection, openDraftSchedule, removeDraftCourse, selectMandatoryCourses } from '../../../../services/mandatoryCourseSelectionService';
import { createRemovalRequest } from '../../../../services/mandatoryRemovalService';
import { assignSlot, changeSlot, getCourseSlots, getDraftSchedule } from '../../../../services/slotAssignmentService';
import { downloadTranscriptPdf, getTranscriptYears } from '../../../../services/transcriptService';
import { getMandatoryCourseCandidates } from '../../../../services/view_advisor_failed_unattended_courses_service';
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
  ADM, ADV, CO, choiceParam, decisionParam, decisionWords, egp, guide, listParam, mentions, plural, studentParam, termLabel, textParam, title,
} from './helpers';

/** The student's user account id (slot management and transcripts are keyed by it). */
async function userIdOf(student, ctx) {
  if (student.userId) return student.userId;
  if (ctx.role !== ADV) return student.id;
  const { data } = await apiClient.get(`/advisor/students/${encodeURIComponent(student.studentId)}`);
  return data.data?.userId;
}
const allCourseCodes = (text) => [...String(text || '').matchAll(/\b([a-z]{2,5})\s?-?(\d{3,4})\b/gi)].map(([, a, b]) => `${a.toUpperCase()} ${b}`);
const draftOf = async (student) => (await getDraftCourseSelection(student.studentId))?.data;
const TYPES = [
  { value: 'lecture', label: 'lecture', words: ['lecture', 'lec'] },
  { value: 'tutorial', label: 'tutorial', words: ['tutorial', 'tut'] },
  { value: 'lab', label: 'lab', words: ['lab'] },
];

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
  guide({
    id: 'check_schedule',
    roles: [ADV, CO],
    description: 'Open a student\'s schedule validation page',
    match: [['check', 'validate', 'review', 'open', 'show'], ['schedule', 'validation']],
    examples: ['Check the schedule of 49-10005'],
    params: [studentParam()],
    to: ({ student }) => `/schedule-validation/${encodeURIComponent(student.studentId)}`,
    reply: ({ student }) => `I opened the schedule check for ${studentTag(student)}.`,
  }),
  guide({
    id: 'plan_bachelor_project',
    roles: [ADV, CO],
    description: 'Plan a student\'s bachelor project and its companion courses',
    match: [['plan', 'set', 'choose', 'add', 'select'], ['bachelor']],
    examples: ['Plan the bachelor project of 49-10005'],
    params: [studentParam()],
    to: ({ student }) => `/draft-courses/${encodeURIComponent(student.studentId)}`,
    reply: ({ student }) => `The bachelor project has its own eligibility and companion-course rules, so I opened the draft courses of ${studentTag(student)}: use the Bachelor project panel there.`,
  }),
  {
    id: 'add_draft_course',
    roles: [ADV, CO],
    description: 'Add an elective or other non-mandatory course to a student\'s draft schedule',
    match: [['add', 'put', 'include', 'register'], ['to the draft', 'to draft', 'draft', 'to the schedule of', 'to schedule of']],
    examples: ['Add CSEN 501 to the draft of 49-10005'],
    params: [
      studentParam(),
      listParam({
        name: 'course',
        ask: 'Which course should I add? Say its code.',
        extract: (text) => allCourseCodes(text)[0] || null,
        load: async (ctx, { student }) => {
          const draft = await draftOf(student);
          return (draft?.availableNonMandatoryCourses || []).filter((c) => !c.selected).map((c) => ({ ...c, draft }));
        },
        label: (c) => `${c.code} ${c.name} (${plural(c.creditHours, 'hour')}${c.fitsInRemainingHours ? '' : ', over the hour limit'})`,
        empty: 'There are no more courses that can be added to this draft.',
        find: (c, text) => c.code === (allCourseCodes(text)[0] || ''),
      }),
    ],
    prepare: async ({ course }) => (course.draft.schedule.editable ? {} : { stop: `This schedule is ${course.draft.schedule.status} and cannot be changed. Reopen it first.` }),
    confirm: ({ course }, labels) => `Add ${course.code} ${course.name} to the ${course.draft.term?.label || ''} draft of ${labels.student}?${course.draft.schedule.id ? '' : ' This also opens their draft schedule.'}`,
    run: async ({ student, course }) => {
      const termId = course.draft.term?.id || null;
      if (!course.draft.schedule.id) await openDraftSchedule(student.studentId, termId);
      await addNonMandatoryCourse(student.studentId, { courseId: course.courseId, offeringId: course.offeringId, termId });
      return { reply: `${course.code} added to the draft of ${student.fullName}.` };
    },
  },
  {
    id: 'remove_draft_course',
    roles: [ADV, CO],
    description: 'Remove a course from a student\'s draft schedule',
    match: [['remove', 'drop', 'delete', 'take off'], ['from the draft', 'from draft', 'draft', 'from the schedule of', 'from schedule of']],
    examples: ['Remove CSEN 501 from the draft of 49-10005'],
    params: [
      studentParam(),
      listParam({
        name: 'course',
        ask: 'Which course should I remove?',
        extract: (text) => allCourseCodes(text)[0] || null,
        load: async (ctx, { student }) => {
          const draft = await draftOf(student);
          if (!draft?.schedule?.editable) return [];
          return (draft.schedule.selectedCourses || []).map((c) => ({ ...c, termId: draft.term?.id }));
        },
        label: (c) => `${c.code} ${c.name || ''}`.trim(),
        empty: 'This draft has no courses that can be removed (it may be empty or no longer editable).',
        find: (c, text) => c.code === (allCourseCodes(text)[0] || ''),
      }),
    ],
    confirm: (params, labels) => `Remove ${labels.course} from the draft of ${labels.student}?`,
    run: async ({ student, course }) => {
      await removeDraftCourse(student.studentId, course.courseId, course.termId);
      return { reply: `${course.code} removed.` };
    },
  },
  {
    id: 'select_mandatory_courses',
    roles: [ADV, CO],
    description: 'Put all of a student\'s mandatory courses into their draft schedule',
    match: [['select', 'add', 'pick', 'choose', 'put'], ['mandatory']],
    examples: ['Select the mandatory courses for 49-10005'],
    params: [studentParam()],
    prepare: async (params) => {
      const draft = await draftOf(params.student);
      const candidates = draft?.mandatoryCandidates || [];
      if (!candidates.length) return { stop: 'This student has no mandatory courses to select.' };
      if (!draft.schedule.editable) return { stop: `This schedule is ${draft.schedule.status} and cannot be changed. Reopen it first.` };
      params.draft = draft;
      params.candidates = candidates;
      return {};
    },
    confirm: ({ candidates }, labels) => `Select these mandatory courses for ${labels.student}: ${candidates.map((c) => c.code || c.courseCode).join(', ')}?`,
    run: async ({ student, draft, candidates }) => {
      await selectMandatoryCourses(student.studentId, candidates.map((c) => c.courseId || c.id || c._id), draft.term?.id || null);
      return { reply: `${plural(candidates.length, 'mandatory course')} selected.`, navigate: `/draft-courses/${encodeURIComponent(student.studentId)}` };
    },
  },
  {
    id: 'assign_slot',
    roles: [ADV, CO],
    description: 'Assign or change a student\'s lecture, tutorial or lab group for a course',
    match: [['assign', 'put', 'move', 'change', 'set'], ['lecture group', 'tutorial group', 'lab group', 'slot', 'tutorial', 'lab', 'lecture']],
    examples: ['Assign 49-10005 to tutorial group T2 in CSEN 401'],
    params: [
      studentParam(),
      listParam({
        name: 'course',
        ask: 'Which course?',
        extract: (text) => allCourseCodes(text)[0] || null,
        load: async (ctx, params) => {
          params.userId = await userIdOf(params.student, ctx);
          const draft = await getDraftSchedule(params.userId);
          if (!draft?.data?.schedule?.editable) return [];
          return draft.data.courses || [];
        },
        label: (c) => `${c.courseCode} ${c.courseName}`,
        empty: 'This student has no editable draft with courses, so slots cannot be assigned.',
        find: (c, text) => c.courseCode === (allCourseCodes(text)[0] || ''),
      }),
      choiceParam({ name: 'type', ask: 'Lecture, tutorial or lab?', choices: TYPES }),
      listParam({
        name: 'slot',
        ask: 'Which group?',
        extract: (text) => /\bgroup\s+([a-z]*\d+)/i.exec(text)?.[1] || /\b([tl]\d{1,2})\b/i.exec(text)?.[1] || null,
        load: async (ctx, params) => {
          const res = await getCourseSlots(params.userId, params.course.offeringId);
          const slots = (res?.data?.slots || []).filter((slot) => slot.type === params.type);
          params.current = slots.find((slot) => slot.assignedToStudent) || null;
          return slots.filter((slot) => !slot.assignedToStudent && !slot.full);
        },
        label: (slot) => `Group ${slot.groupNumber}, ${slot.day} ${slot.startTime}-${slot.endTime}, ${slot.remaining} seats left`,
        empty: (params) => `There is no other ${params.type} group with free seats in ${params.course.courseCode}.`,
        find: (slot, text) => String(slot.groupNumber).toLowerCase() === String(text).toLowerCase().trim() || mentions(text, slot.day),
      }),
    ],
    confirm: (params, labels) => `${params.current ? `Move ${labels.student} from group ${params.current.groupNumber} to` : `Assign ${labels.student} to`} ${labels.slot} for the ${params.course.courseCode} ${params.type}?`,
    run: async ({ userId, course, slot, current }) => {
      if (current) await changeSlot(userId, course.offeringId, current.id, slot.id);
      else await assignSlot(userId, course.offeringId, slot.id);
      return { reply: `Done: group ${slot.groupNumber} for the ${course.courseCode} ${slot.type}.` };
    },
  },
  {
    id: 'download_student_transcript',
    roles: [ADV, CO],
    description: 'Download a student\'s transcript as a PDF',
    match: [['download', 'get', 'export', 'print', 'save'], ['transcript']],
    examples: ['Download the transcript of 49-10005'],
    params: [
      studentParam(),
      listParam({
        name: 'year',
        ask: 'Which academic year?',
        extract: (text) => (/\d{4}\/\d{4}/.exec(text) || [null])[0],
        load: async (ctx, params) => {
          params.userId = await userIdOf(params.student, ctx);
          return getTranscriptYears(params.userId);
        },
        label: (year) => year,
        empty: 'This student has no transcript years yet.',
        find: (year, text) => text.includes(year),
      }),
    ],
    confirm: null,
    run: async ({ userId, year, student }) => {
      await downloadTranscriptPdf(userId, year);
      return { reply: `The ${year} transcript of ${student.fullName} is downloading.` };
    },
  },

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
  {
    id: 'check_extra_hours_eligibility',
    roles: [ADV],
    description: 'Tell me whether a student can get extra credit hours, and how many',
    match: [['can', 'eligible', 'eligibility', 'how many', 'allowed'], ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['Is 49-10005 eligible for extra hours?'],
    params: [studentParam()],
    confirm: null,
    run: async ({ student }) => {
      const e = await getStudentExtraHoursEligibility(student.studentId);
      if (!e.limits.canRequestExtraHours) return { reply: `${student.fullName} cannot get extra hours: ${e.limits.blockReason}` };
      const active = e.hasActiveRequest ? ' They already have an active request.' : '';
      return { reply: `${student.fullName} can get up to ${plural(e.limits.maxAllowedExtraHours, 'extra hour')} (${e.limits.maxTotalHours} hours in total). New courses cost ${egp(e.pricing.newPricePerHour)} and repeated ones ${egp(e.pricing.repeatedPricePerHour)} per hour.${active}` };
    },
  },
  {
    id: 'request_extra_hours',
    roles: [ADV],
    description: 'Request extra credit hours for one of my students',
    match: [['request', 'submit', 'ask for', 'apply for', 'new'], ['extra hour', 'extra-hour', 'extra credit']],
    examples: ['Request extra hours for 49-10005 in CSEN 401'],
    params: [
      studentParam(),
      {
        name: 'courses',
        free: true,
        ask: 'Which courses? Say their codes, for example "CSEN 401 and MATH 203".',
        extract: (text) => {
          const codes = allCourseCodes(text);
          return codes.length ? codes : null;
        },
        resolve: async (value) => {
          const codes = Array.isArray(value) ? value : allCourseCodes(value);
          if (!codes.length) return { ask: 'Please say the course codes, for example "CSEN 401".' };
          const found = [];
          for (const code of codes) {
            const list = (await courseService.getCourses({ search: code }))?.data || [];
            const course = list.find((c) => c.code.toUpperCase() === code);
            if (!course) return { ask: `I could not find ${code} in the catalogue. Which courses?` };
            found.push(course);
          }
          return { value: found, label: found.map((c) => c.code).join(', ') };
        },
      },
      {
        name: 'repeated',
        free: true,
        ask: 'Which of these are repeated (failed before)? Say their codes, "all" or "none".',
        extract: () => null,
        resolve: async (value, ctx, { courses }) => {
          const text = String(value || '').toLowerCase().trim();
          if (/^(none|no|nothing|no repeated)$/.test(text)) return { value: [], label: 'none repeated' };
          if (/^(all|all of them|both)$/.test(text)) return { value: courses.map((c) => c.code), label: 'all repeated' };
          const codes = allCourseCodes(text).filter((code) => courses.some((c) => c.code === code));
          return codes.length ? { value: codes, label: `${codes.join(', ')} repeated` } : { ask: 'Say the codes of the repeated courses, "all" or "none".' };
        },
      },
      textParam({ name: 'note', ask: 'Any note for the coordinator?', markers: ['note', 'because'], optional: () => true }),
    ],
    prepare: async (params) => {
      const e = await getStudentExtraHoursEligibility(params.student.studentId);
      if (!e.limits.canRequestExtraHours) return { stop: `${params.student.fullName} cannot get extra hours: ${e.limits.blockReason}` };
      if (e.hasActiveRequest) return { stop: `${params.student.fullName} already has an active extra-hours request.` };
      const hours = params.courses.reduce((sum, c) => sum + Number(c.creditHours || 0), 0);
      if (hours > e.limits.maxAllowedExtraHours) return { stop: `That is ${plural(hours, 'hour')}, more than the ${e.limits.maxAllowedExtraHours} extra hours allowed.` };
      params.eligibility = e;
      params.hours = hours;
      params.cost = params.courses.reduce((sum, c) => sum + Number(c.creditHours || 0) * (params.repeated.includes(c.code) ? e.pricing.repeatedPricePerHour : e.pricing.newPricePerHour), 0);
      return {};
    },
    confirm: (params, labels) => `Request ${plural(params.hours, 'extra hour')} for ${labels.student}: ${labels.courses} (${labels.repeated}), about ${egp(params.cost)}${params.note ? `, noting "${params.note}"` : ''}? The coordinator decides.`,
    run: async ({ student, courses, repeated, note, eligibility }) => {
      await submitExtraHoursRequest(student.studentId, {
        courses: courses.map((c) => ({ courseCode: c.code, courseTitle: c.name, creditHours: Number(c.creditHours), isRepeated: repeated.includes(c.code) })),
        isGraduatingWithinOneYear: Boolean(eligibility.limits.isGraduatingWithinOneYear),
        advisorNote: note || '',
      });
      return { reply: 'Extra-hours request submitted. The coordinator will review it.', navigate: '/extra-hours-history' };
    },
  },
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
    id: 'edit_graduation_plan',
    roles: [ADV],
    description: 'Edit a graduation plan by hand in the plan builder',
    match: [['edit', 'change', 'adjust', 'move', 'open'], ['graduation plan', 'grad plan', 'plan builder']],
    examples: ['Edit a graduation plan'],
    to: '/graduation/new',
    reply: 'I opened the plan builder. To have me draft a plan instead, say "create a graduation plan for" and the student ID.',
  }),
  {
    id: 'request_exit_exam',
    roles: [ADV],
    description: 'Request an exit exam for a student\'s remaining course that has no published offering',
    match: [['request', 'ask for', 'submit', 'book'], ['exit exam', 'exit-exam']],
    examples: ['Request an exit exam for 49-10005 in CSEN 1061'],
    params: [
      studentParam(),
      listParam({
        name: 'course',
        ask: 'For which remaining course? Say its code.',
        extract: (text) => allCourseCodes(text)[0] || null,
        load: async (ctx, { student }) => (await getStudentGraduationStatus(student.studentId))?.data?.remainingCourses || [],
        label: (c) => `${c.code} ${c.name}`,
        empty: 'This student has no remaining courses.',
        find: (c, text) => c.code === (allCourseCodes(text)[0] || ''),
        limit: 6,
      }),
      textParam({ name: 'reason', ask: 'What is the reason for the exit exam?', markers: ['because', 'reason'] }),
    ],
    confirm: (params, labels) => `Request an exit exam for ${labels.student} in ${labels.course}, because "${params.reason}"?`,
    run: async ({ student, course, reason }) => {
      await requestExitExam(student.studentId, { courseId: course.id, reason });
      return { reply: 'Exit exam requested. The coordinator will review it.' };
    },
  },
  {
    id: 'request_course_removal',
    roles: [ADV],
    description: 'Request removing or deferring a mandatory course for a student',
    match: [['remove', 'removal', 'defer', 'deferral', 'drop'], ['mandatory', 'course for', 'course of']],
    examples: ['Request a mandatory course removal for 49-10005'],
    params: [
      studentParam(),
      listParam({
        name: 'course',
        ask: 'Which mandatory course?',
        extract: (text) => allCourseCodes(text)[0] || null,
        load: async (ctx, { student }) => (await getMandatoryCourseCandidates(student.studentId))?.data?.mandatoryCourseCandidates || [],
        label: (c) => `${c.code || c.courseCode} ${c.name || c.courseName || ''}`.trim(),
        empty: 'This student has no mandatory courses that can be removed.',
        find: (c, text) => (c.code || c.courseCode) === (allCourseCodes(text)[0] || ''),
      }),
      choiceParam({
        name: 'category',
        ask: 'Why should it be removed: it is mandatory by mistake (makeup eligibility), or a deferral?',
        choices: [
          { value: 'makeup_eligibility', label: 'incorrect mandatory designation (makeup eligibility)', words: ['makeup', 'make-up', 'mistake', 'incorrect', 'designation'] },
          { value: 'deferral', label: 'deferral', words: ['defer', 'deferral', 'postpone', '157'] },
        ],
      }),
      choiceParam({
        name: 'makeupType',
        when: (params) => params.category === 'makeup_eligibility',
        ask: 'First or second makeup?',
        choices: [
          { value: 'first-makeup', label: 'first makeup', words: ['first', '1st'] },
          { value: 'second-makeup', label: 'second makeup', words: ['second', '2nd'] },
        ],
      }),
      textParam({ name: 'reason', ask: 'Please give the reason the coordinator will read.', markers: ['because', 'reason'] }),
    ],
    confirm: (params, labels) => `Request removing ${labels.course} for ${labels.student} as ${labels.category}${labels.makeupType ? ` (${labels.makeupType})` : ''}, because "${params.reason}"?`,
    run: async ({ student, course, category, makeupType, reason }) => {
      await createRemovalRequest(student.studentId, { courseId: course._id || course.id || course.courseId, category, reason, ...(makeupType && { makeupType }) });
      return { reply: 'Removal request sent to the coordinator.' };
    },
  },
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
    id: 'edit_schedule_group',
    roles: [CO],
    description: 'Edit a standard schedule group (template) by hand',
    match: [['edit', 'change', 'adjust', 'open'], ['schedule group', 'template', 'group builder']],
    examples: ['Edit a schedule group'],
    to: '/catalogue/templates',
    reply: 'I opened the groups page. To have me build a group, say for example "create group 1 for CS semester 3".',
  }),
  {
    id: 'pending_work_summary',
    roles: [CO],
    description: 'Summarise pending advising work across all students',
    match: [['pending', 'outstanding', 'open', 'left to do', 'summary'], ['work', 'requests', 'schedules', 'advising']],
    examples: ['What advising work is still pending?'],
    params: [],
    confirm: null,
    run: async () => {
      const { data } = await apiClient.get('/coordinator/pending-work');
      const m = data.data?.metrics || {};
      return { reply: `${m.openAdvisingSchedules ?? 0} advising schedules are still open and ${m.pendingRequests ?? 0} requests are pending, across ${m.totalStudents ?? 0} students.`, navigate: '/coordinator/pending-work' };
    },
  },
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
