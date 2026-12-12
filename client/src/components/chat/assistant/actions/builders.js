import { courseService } from '../../../../services/courseService';
import { offeringService } from '../../../../services/offeringService';
import { termService } from '../../../../services/termService';
import { createGraduationPlan, getStudentGraduationStatus } from '../../../../services/graduationService';
import { createTemplate, getTemplateOptions } from '../../../../services/scheduleTemplateService';
import {
  allNumbers, buildTemplateCourses, groupNumberOf, hasType, lectureGroupForTutorial,
} from '../../../../pages/Catalogue/templateSlotGroups';
import { extractCourseCode, extractNumber, normalize } from '../commandParser';
import {
  ADM, ADV, CO, choiceParam, courseParam, listParam, option, plural, studentParam, termLabel, termMatches,
} from './helpers';

/*
  Tasks that the website does in builder pages: creating offerings with their timetable slots,
  drafting a graduation plan and building a standard schedule group. The assistant collects the
  details in conversation (or works the plan out itself) and always shows the result before saving.
*/

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
// The university's standard teaching slots, so "Sunday second slot" is enough.
const STANDARD_SLOTS = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15'], ['15:45', '17:15']];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];
const TYPES = [
  { value: 'lecture', words: ['lecture', 'lec'] },
  { value: 'tutorial', words: ['tutorial', 'tut'] },
  { value: 'lab', words: ['lab', 'laboratory'] },
];
const DONE = /^(done|that'?s all|that is all|finished|no|nope|no more|no more slots|nothing else|stop|none)$/;
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const pad = (n) => String(n).padStart(2, '0');

/** "8:30 to 10", "2pm-3:30pm", "second slot", "slot 3" -> ['08:30', '10:00']. */
export function parseTimes(text) {
  const raw = String(text || '').toLowerCase();
  const ordinal = ORDINALS.findIndex((word, i) => new RegExp(`\\b(?:${word}|${i + 1}(?:st|nd|rd|th))\\s+slot\\b|\\bslot\\s+(?:${i + 1}|${word})\\b`).test(raw));
  if (ordinal >= 0) return STANDARD_SLOTS[ordinal];
  const range = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:to|until|till|-|–)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/.exec(raw);
  if (!range) return null;
  const at = (h, m = '00', half) => {
    let hour = Number(h);
    if (half === 'pm' && hour < 12) hour += 12;
    if (half === 'am' && hour === 12) hour = 0;
    if (!half && hour >= 1 && hour <= 7) hour += 12; // "1 to 2:30" in a timetable means the afternoon
    return hour <= 23 && Number(m) <= 59 ? `${pad(hour)}:${m}` : null;
  };
  const start = at(range[1], range[2], range[3] || range[6]);
  const end = at(range[4], range[5], range[6]);
  return start && end && toMinutes(start) < toMinutes(end) ? [start, end] : null;
}

/** One spoken slot: "lecture group 1 Sunday 8:30 to 10:00 in C7.301 for 120 students". */
export function parseSlot(text) {
  const raw = String(text || '');
  const clean = normalize(raw);
  const type = TYPES.find((t) => t.words.some((w) => new RegExp(`\\b${w}s?\\b`).test(clean)))?.value;
  const group = /\b(?:group|grp|g|l|t|lab|tut|tutorial|lec|lecture)\s*(\d{1,3})\b/i.exec(raw)?.[1];
  const day = DAYS.find((d) => clean.includes(d.toLowerCase()));
  const times = parseTimes(raw);
  const room = /\b(?:in|room|at|location)\s+(?:room\s+)?([A-Za-z]{1,3}\d[\w.-]*|[A-Za-z][\w.-]*\d[\w.-]*)/i.exec(raw)?.[1];
  const capacity = /\b(?:for|capacity(?: of)?|cap(?:acity)?|seats?|max(?:imum)?)\s*(\d{1,4})\b|\b(\d{1,4})\s*(?:students|seats|places)\b/i.exec(raw);
  return {
    componentType: type, groupNumber: group, day, startTime: times?.[0], endTime: times?.[1],
    location: room, capacity: capacity ? Number(capacity[1] || capacity[2]) : undefined,
  };
}

const SLOT_PARTS = [
  ['componentType', 'the type (lecture, tutorial or lab)'], ['groupNumber', 'the group number'], ['day', 'the day'],
  ['startTime', 'the time (for example 8:30 to 10:00, or "second slot")'], ['location', 'the room'], ['capacity', 'the number of seats'],
];
const slotLabel = (s) => `${s.componentType} group ${s.groupNumber}, ${s.day} ${s.startTime}-${s.endTime}, ${s.location}, ${s.capacity} seats`;
const overlaps = (a, b) => a.day === b.day && toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);

const searchCatalogue = async (query) => ({ items: (await courseService.getCourses({ search: query }))?.data || [] });
const allTerms = async () => {
  const res = await termService.getTerms();
  return Array.isArray(res?.data) ? res.data : [];
};
const termParam = (ask, load = allTerms) => listParam({
  name: 'term',
  ask,
  extract: (text) => (/\b(?:20\d{2}|spring|summer|winter|fall)\b/i.test(text) ? text : null),
  load,
  label: (t) => `${termLabel(t)}${t.status ? ` (${t.status})` : ''}`,
  empty: 'There are no academic terms yet.',
  find: (t, text) => termMatches(t, text),
});
const offeringLabel = (o) => `${o.course?.code} ${o.course?.name}, ${termLabel(o.term)}`;

// ---- Offerings (administrator) ----

const offeringParam = (ask) => listParam({
  name: 'offering',
  ask,
  extract: (text) => (extractCourseCode(text) ? text : null),
  load: async () => (await offeringService.getOfferings()) || [],
  label: offeringLabel,
  empty: 'There are no offerings.',
  find: (o, text) => {
    const code = extractCourseCode(text);
    return (!code || o.course?.code === code) && (!/\d{4}|spring|summer|winter/i.test(text) || termMatches(o.term || {}, text));
  },
});
const slotParam = (ask) => ({
  name: 'slot',
  free: true,
  ask,
  extract: () => null,
  resolve: async (value, ctx, { offering }) => {
    const slots = offering.slots || [];
    if (!slots.length) return { error: `${offering.course?.code} has no slots yet.` };
    const options = slots.map((s) => option(s, slotLabel(s)));
    const wanted = parseSlot(value || '');
    const hits = value ? options.filter(({ value: s }) => (!wanted.componentType || s.componentType === wanted.componentType)
      && (!wanted.groupNumber || groupNumberOf(s.groupNumber) === Number(wanted.groupNumber)) && (!wanted.day || s.day === wanted.day)) : [];
    if (hits.length === 1) return hits[0];
    return { ask: 'Which slot?', options: (hits.length ? hits : options).slice(0, 12) };
  },
});

const SLOT_FIELDS = [
  { value: 'day', label: 'day', words: ['day', 'move it to', 'monday', 'sunday', 'saturday', 'tuesday', 'wednesday', 'thursday'] },
  { value: 'time', label: 'time', words: ['time', 'start', 'end', 'earlier', 'later'] },
  { value: 'location', label: 'room', words: ['room', 'location', 'hall', 'venue'] },
  { value: 'capacity', label: 'capacity', words: ['capacity', 'seats', 'size', 'students'] },
  { value: 'groupNumber', label: 'group number', words: ['group number', 'renumber'] },
];

export const BUILDER_ACTIONS = [
  {
    id: 'create_offering',
    roles: [ADM],
    description: 'Create a course offering for a term, with its lecture, tutorial and lab slots',
    match: [['create', 'add', 'new', 'offer', 'open'], ['offering']],
    examples: ['Create an offering of CSEN 301 in Spring 2026/2027'],
    params: [
      courseParam(searchCatalogue, 'Which course should be offered? Say its code.'),
      termParam('In which term?'),
      {
        name: 'slots',
        free: true,
        keepOnNo: true, // "no more" ends the list instead of cancelling the offering
        ask: 'Tell me the first slot, for example "lecture group 1 Sunday 8:30 to 10:00 in H13 for 120 students". Say "done" to create it without slots.',
        extract: () => null,
        resolve: async (value, ctx, params) => {
          params.collected = params.collected || [];
          const text = String(value ?? '').trim();
          if (DONE.test(normalize(text))) {
            return { value: params.collected, label: params.collected.length ? params.collected.map(slotLabel).join('; ') : 'no slots yet' };
          }
          const slot = { ...(params.partialSlot || {}), ...Object.fromEntries(Object.entries(parseSlot(text)).filter(([, v]) => v !== undefined)) };
          const missing = SLOT_PARTS.filter(([key]) => !slot[key]).map(([, what]) => what);
          if (missing.length) {
            params.partialSlot = slot;
            return { ask: `I still need ${missing.join(', ')} for this slot.` };
          }
          params.partialSlot = null;
          const clash = params.collected.find((other) => overlaps(other, slot) && normalize(other.location) === normalize(slot.location));
          if (clash) return { ask: `That would double-book ${slot.location} with ${slotLabel(clash)}. Tell me the slot again with another room or time.` };
          params.collected.push(slot);
          return { ask: `Added ${slotLabel(slot)}. Tell me the next slot, or say "done".` };
        },
      },
    ],
    confirm: ({ course, term, slots }) => `Create the ${course.code} offering in ${termLabel(term)}${slots.length ? ` with ${plural(slots.length, 'slot')}:\n${slots.map((s) => `• ${slotLabel(s)}`).join('\n')}\n` : ' without slots'}? It stays unpublished until you publish it.`,
    run: async ({ course, term, slots }) => {
      await offeringService.createOffering({ course: course._id, term: term._id, academicYear: term.academicYear, published: false, slots });
      return { reply: `The ${course.code} offering for ${termLabel(term)} was created (unpublished). Say "publish the ${course.code} offering" when it is ready.`, navigate: '/catalogue' };
    },
  },
  {
    id: 'edit_offering_slot',
    roles: [ADM],
    description: 'Change the day, time, room, capacity or group number of an offering slot',
    match: [['change', 'move', 'edit', 'update', 'set', 'reschedule'], ['slot', 'lecture', 'tutorial', 'lab', 'room', 'capacity']],
    examples: ['Move the CSEN 301 lecture to Monday'],
    params: [
      offeringParam('Which offering? Say the course code.'),
      slotParam('Which slot should I change?'),
      choiceParam({ name: 'field', ask: 'What should I change: day, time, room, capacity or group number?', choices: SLOT_FIELDS }),
      {
        name: 'value',
        free: true,
        ask: 'What should it be?',
        extract: () => null,
        resolve: async (value, ctx, { field }) => {
          const text = String(value ?? '');
          if (field === 'day') {
            const day = DAYS.find((d) => normalize(text).includes(d.toLowerCase()));
            return day ? { value: { day }, label: day } : { ask: 'Which day of the week?' };
          }
          if (field === 'time') {
            const times = parseTimes(text);
            return times ? { value: { startTime: times[0], endTime: times[1] }, label: `${times[0]}-${times[1]}` } : { ask: 'Say a start and end time, for example 10:15 to 11:45, or "second slot".' };
          }
          if (field === 'capacity') {
            const n = extractNumber(text);
            return Number.isInteger(n) && n >= 1 ? { value: { capacity: n }, label: `${n} seats` } : { ask: 'How many seats? Say a whole number.' };
          }
          if (field === 'groupNumber') {
            const n = /\d+/.exec(text)?.[0];
            return n ? { value: { groupNumber: n }, label: `group ${n}` } : { ask: 'Which group number?' };
          }
          const room = text.trim().replace(/^(?:to|room|in)\s+/i, '');
          return room ? { value: { location: room }, label: room } : { ask: 'Which room?' };
        },
      },
    ],
    confirm: ({ offering, slot }, labels) => `Change the ${labels.field} of ${offering.course?.code} ${slotLabel(slot)} to ${labels.value}?`,
    run: async ({ offering, slot, value }) => {
      await offeringService.updateSlot(offering._id, slot._id, value);
      return { reply: `${offering.course?.code} ${slot.componentType} group ${slot.groupNumber} was updated.` };
    },
  },
  {
    id: 'delete_offering_slot',
    roles: [ADM],
    description: 'Remove one slot from a course offering',
    match: [['delete', 'remove', 'cancel', 'drop'], ['slot', 'lecture slot', 'tutorial slot', 'lab slot']],
    examples: ['Remove a CSEN 301 lab slot'],
    params: [offeringParam('Which offering? Say the course code.'), slotParam('Which slot should I remove?')],
    confirm: ({ offering, slot }) => `Remove ${offering.course?.code} ${slotLabel(slot)}?${slot.assignedStudentsCount ? ` ${plural(slot.assignedStudentsCount, 'student')} are assigned to it.` : ''}`,
    run: async ({ offering, slot }) => {
      await offeringService.deleteSlot(offering._id, slot._id);
      return { reply: `The ${offering.course?.code} ${slot.componentType} slot was removed.` };
    },
  },

  // ---- Graduation plan (advisor) ----
  {
    id: 'create_graduation_plan',
    roles: [ADV],
    description: 'Draft a graduation plan that places a student\'s remaining courses into the next terms',
    match: [['create', 'new', 'make', 'build', 'draft', 'plan out'], ['graduation plan', 'grad plan', 'graduation']],
    examples: ['Create a graduation plan for 49-10005'],
    params: [studentParam('Which advising student is the plan for? Say their student ID or name.')],
    prepare: async (params) => {
      const status = (await getStudentGraduationStatus(params.student.studentId))?.data || {};
      const terms = status.nextTerms || [];
      const remaining = status.remainingCourses || [];
      if (!remaining.length) return { stop: `${params.student.fullName} has no remaining courses, so there is nothing to plan.` };
      if (!terms.length) return { stop: 'There are no upcoming terms to plan into. Create the next terms first.' };
      params.draft = draftPlan(terms, remaining);
      return {};
    },
    confirm: ({ student, draft }) => {
      const lines = draft.terms.map((t) => `• ${t.season} ${t.academicYear} (${t.hours}/${t.creditLimit} h): ${t.courses.map((c) => c.code).join(', ') || 'nothing'}`);
      const left = draft.unplaced.length ? `\nCould not fit: ${draft.unplaced.map((c) => c.code).join(', ')}. You can move courses or add an exit exam in the plan builder.` : '';
      return `Here is a draft for ${student.fullName}:\n${lines.join('\n')}${left}\n\nSave it as a private draft? You can review it before submitting.`;
    },
    run: async ({ student, draft }) => {
      const res = await createGraduationPlan({
        studentId: student.studentId,
        terms: draft.terms.map(({ season, academicYear }) => ({ season, academicYear })),
        assignments: draft.terms.flatMap((t) => t.courses.map((c) => ({ courseId: c.id, season: t.season, academicYear: t.academicYear }))),
      });
      const id = res?.data?.plan?.id;
      return { reply: `The draft graduation plan for ${student.fullName} was saved. Say "submit the graduation plan of ${student.studentId}" when it is final.`, navigate: id ? `/graduation/${id}` : '/graduation' };
    },
  },

  // ---- Standard schedule group (coordinator) ----
  {
    id: 'create_schedule_group',
    roles: [CO],
    description: 'Create a standard schedule group (template) for a major and semester from the offered slots',
    match: [['create', 'new', 'make', 'build'], ['schedule group', 'standard group', 'template', 'group']],
    examples: ['Create group 1 for CS semester 3 in Spring 2026/2027'],
    params: [
      termParam('For which term?', async () => (await getTemplateOptions())?.terms || []),
      choiceParam({ name: 'major', ask: 'Which major: CS or DMET?', choices: ['CS', 'DMET'].map((m) => ({ value: m, label: m, words: [m.toLowerCase()] })) }),
      {
        name: 'semester',
        free: true,
        ask: 'Which semester (1 to 10)?',
        extract: (text) => /\bsemester\s+(\w+)/i.exec(text)?.[1] || null,
        resolve: async (value) => {
          const n = extractNumber(String(value ?? ''));
          return Number.isInteger(n) && n >= 1 && n <= 10 ? { value: n, label: `semester ${n}` } : { ask: 'Please say a semester from 1 to 10.' };
        },
      },
      {
        name: 'group',
        free: true,
        ask: 'Which group number?',
        extract: (text) => /\bgroup\s+(\w+)/i.exec(text)?.[1] || null,
        resolve: async (value, ctx, params) => {
          const { offerings = [] } = await getTemplateOptions(params.term._id, { major: params.major, semester: params.semester });
          if (!offerings.length) return { error: `No published ${params.major} semester ${params.semester} offerings exist in ${termLabel(params.term)}.` };
          params.offerings = offerings;
          const groups = allNumbers(offerings, 'lecture');
          const n = extractNumber(String(value ?? ''));
          if (Number.isInteger(n) && groups.includes(n)) return { value: n, label: `group ${n}` };
          if (!groups.length) return { error: 'These offerings have no lecture groups yet.' };
          return { ask: 'Which group number?', options: groups.map((g) => option(g, `Group ${g}`)) };
        },
      },
    ],
    prepare: async (params) => {
      const built = buildGroup(params.offerings, params.group);
      if (!built) return { stop: `I could not build group ${params.group} without clashes: no tutorial group fits every course. Please build it in the group editor.` };
      params.built = built;
      return {};
    },
    confirm: ({ term, major, semester, group, built }) => `Create ${major} semester ${semester}, group ${group} in ${termLabel(term)} with:\n${built.summary.map((line) => `• ${line}`).join('\n')}${built.skipped.length ? `\nLeft out (no lecture group ${group}): ${built.skipped.join(', ')}` : ''}\n\nSave it?`,
    run: async ({ term, major, semester, group, built }) => {
      await createTemplate({ term: term._id, major, semester, groupNumber: group, courses: built.courses });
      return { reply: `${major} semester ${semester}, group ${group} was created. You can assign students to it from the groups page.`, navigate: '/catalogue/templates' };
    },
  },
];

/**
 * Places remaining courses into the plan terms, earliest first: a course goes in the first term whose
 * season it is offered in, after its remaining prerequisites, within the term's credit-hour limit.
 */
export function draftPlan(terms, remaining) {
  const plan = terms.slice(0, 3).map((t) => ({ ...t, hours: 0, courses: [] }));
  const placedAt = new Map();
  const remainingIds = new Set(remaining.map((c) => c.id));
  const order = [...remaining].sort((a, b) => (b.failed - a.failed) || ((a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99)));
  let progress = true;
  while (progress) {
    progress = false;
    for (const course of order) {
      if (placedAt.has(course.id)) continue;
      const prereqs = (course.prerequisites || []).filter((id) => remainingIds.has(id));
      if (prereqs.some((id) => !placedAt.has(id))) continue;
      const after = Math.max(-1, ...prereqs.map((id) => placedAt.get(id)));
      const index = plan.findIndex((t, i) => i > after
        && (!course.allowedSeasons?.length || course.allowedSeasons.includes(t.season))
        && t.hours + course.creditHours <= (t.creditLimit ?? Infinity));
      if (index < 0) continue;
      plan[index].courses.push(course);
      plan[index].hours += course.creditHours;
      placedAt.set(course.id, index);
      progress = true;
    }
  }
  return { terms: plan, unplaced: order.filter((c) => !placedAt.has(c.id)) };
}

/**
 * Builds study group N the way the server checks it: lecture group N in every course, one tutorial
 * group shared by all courses (and owned by lecture N), and any lab group, all without clashes.
 */
export function buildGroup(offerings, group) {
  const usable = offerings.filter((o) => !hasType(o, 'lecture') || allNumbers([o], 'lecture').includes(group));
  const skipped = offerings.filter((o) => !usable.includes(o)).map((o) => o.course?.code);
  if (!usable.length) return null;
  const withTutorials = usable.filter((o) => hasType(o, 'tutorial'));
  const tutorials = withTutorials.length
    ? allNumbers([withTutorials[0]], 'tutorial').filter((t) => withTutorials.every((o) => allNumbers([o], 'tutorial').includes(t)
      && [null, group].includes(lectureGroupForTutorial(o, t))))
    : [''];
  const slotsOf = (o, type, n) => (o.slots || []).filter((s) => String(s.componentType).toLowerCase() === type && groupNumberOf(s.groupNumber) === Number(n));
  for (const tutorial of tutorials) {
    const chosen = usable.flatMap((o) => [...slotsOf(o, 'lecture', group), ...(tutorial === '' ? [] : slotsOf(o, 'tutorial', tutorial))]);
    if (chosen.some((a, i) => chosen.some((b, j) => j > i && overlaps(a, b)))) continue;
    const labs = {};
    let ok = true;
    for (const o of usable.filter((x) => hasType(x, 'lab'))) {
      const lab = allNumbers([o], 'lab').find((n) => slotsOf(o, 'lab', n).every((s) => !chosen.some((c) => overlaps(c, s))));
      if (lab === undefined) { ok = false; break; }
      labs[o._id] = lab;
      chosen.push(...slotsOf(o, 'lab', lab));
    }
    if (!ok) continue;
    const selected = Object.fromEntries(usable.map((o) => [o._id, { labNumber: labs[o._id] ?? '' }]));
    return {
      courses: buildTemplateCourses(usable, selected, group, tutorial),
      summary: usable.map((o) => [o.course?.code, `L${group}`, hasType(o, 'tutorial') && `T${tutorial}`, labs[o._id] !== undefined && `Lab ${labs[o._id]}`].filter(Boolean).join(' ')),
      skipped,
    };
  }
  return null;
}
