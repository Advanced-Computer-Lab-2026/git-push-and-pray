import { courseService } from '../../../../services/courseService';
import { offeringService } from '../../../../services/offeringService';
import { setStudentAccountStatus } from '../../../../services/studentService';
import { termService } from '../../../../services/termService';
import { extractCourseCode, extractNumber, normalize } from '../commandParser';
import { ADM, choiceParam, courseParam, guide, listParam, studentParam, termLabel, termMatches, textAfter, textParam } from './helpers';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n) => String(n).padStart(2, '0');
/** "2027-01-18", "18/1/2027", "18 January 2027" or "January 18, 2027" -> "2027-01-18". */
export function parseDate(text) {
  const raw = String(text || '').toLowerCase();
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(raw);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(raw);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  const month = MONTHS.findIndex((name) => raw.includes(name.slice(0, 3)));
  const year = /\b(20\d{2})\b/.exec(raw)?.[1];
  const day = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(raw.replace(/\b20\d{2}\b/, ''))?.[1];
  if (month >= 0 && year && day && Number(day) <= 31) return `${year}-${pad(month + 1)}-${pad(day)}`;
  return null;
}
const dateParam = (name, ask) => ({
  name,
  free: true,
  ask,
  extract: () => null,
  resolve: async (value) => {
    const date = parseDate(value);
    return date ? { value: date, label: new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { dateStyle: 'medium' }) } : { ask: `${ask} For example 18 January 2027.` };
  },
});
const TERM_DATES = [
  ['termStart', 'When does the term start?', 'term start'],
  ['termEnd', 'When does the term end?', 'term end'],
  ['teachingStart', 'When does teaching start?', 'teaching start'],
  ['teachingEnd', 'When does teaching end?', 'teaching end'],
  ['advisingDeadline', 'What is the advising deadline?', 'advising deadline'],
  ['normalSwapDeadline', 'What is the deadline for normal students to swap groups?', 'swap deadline'],
];
const SEASONS = ['Winter', 'Spring', 'Summer'].map((season) => ({ value: season, label: season, words: [season.toLowerCase()] }));
const COURSE_TYPES = [
  { value: 'core', label: 'core', words: ['core', 'mandatory', 'compulsory'] },
  { value: 'elective', label: 'elective', words: ['elective', 'optional'] },
  { value: 'huma', label: 'humanities', words: ['huma', 'humanities', 'humanity'] },
];
const numberParam = (name, ask, { min = 0, max = 40 } = {}) => ({
  name,
  free: true,
  ask,
  extract: () => null,
  resolve: async (value) => {
    const n = extractNumber(String(value ?? ''));
    return Number.isFinite(n) && n >= min && n <= max ? { value: n, label: String(n) } : { ask: `Please say a number from ${min} to ${max}.` };
  },
});
const seasonsParam = {
  name: 'seasons',
  free: true,
  ask: 'In which seasons is it offered? Winter, Spring, Summer, or several.',
  extract: () => null,
  resolve: async (value) => {
    const clean = normalize(value);
    const seasons = SEASONS.filter((s) => clean.includes(s.words[0])).map((s) => s.value);
    return seasons.length ? { value: seasons, label: seasons.join(' and ') } : { ask: 'Say Winter, Spring and/or Summer.' };
  },
};
const COURSE_FIELDS = [
  { value: 'name', label: 'name', words: ['name', 'title', 'rename', 'call it'] },
  { value: 'creditHours', label: 'credit hours', words: ['credit', 'hours'] },
  { value: 'courseType', label: 'type', words: ['type', 'core', 'elective', 'huma'] },
  { value: 'recommendedSemester', label: 'recommended semester', words: ['semester'] },
  { value: 'offeringSeasons', label: 'offering seasons', words: ['season', 'offered'] },
  { value: 'description', label: 'description', words: ['description', 'describe'] },
];
/** The fields updateCourse needs: the whole course, with prerequisites as codes. */
const courseBody = (c) => ({
  code: c.code,
  name: c.name,
  creditHours: c.creditHours,
  lectureHours: c.lectureHours,
  tutorialHours: c.tutorialHours,
  labHours: c.labHours,
  courseType: c.courseType,
  faculty: c.faculty,
  major: c.major,
  recommendedSemester: c.recommendedSemester,
  offeringSeasons: c.offeringSeasons,
  description: c.description,
  prerequisites: (c.prerequisites || []).map((p) => p?.code || p),
});

const searchCatalogue = async (query) => {
  const res = await courseService.getCourses({ search: query });
  return { items: Array.isArray(res?.data) ? res.data : [] };
};
const allTerms = async () => {
  const res = await termService.getTerms();
  return Array.isArray(res?.data) ? res.data : [];
};
const offeringLabel = (o) => `${o.course?.code} ${o.course?.name}, ${termLabel(o.term)}${o.published ? '' : ' (unpublished)'}`;
const findOffering = (o, text) => {
  const code = extractCourseCode(text);
  return (!code || o.course?.code === code) && (!/\d{4}|spring|summer|winter|fall/i.test(text) || termMatches(o.term || {}, text));
};

const offeringParam = (ask, filter, empty) => listParam({
  name: 'offering',
  ask,
  extract: (text) => (extractCourseCode(text) ? text : null),
  load: async () => ((await offeringService.getOfferings()) || []).filter(filter),
  label: offeringLabel,
  empty,
  find: findOffering,
});

const termParam = (name, ask, markers) => listParam({
  name,
  ask,
  extract: (text) => {
    const part = textAfter(text, markers);
    return part ? part.split(/\b(?:to|into)\b/i)[0].trim() : null;
  },
  load: allTerms,
  label: (t) => `${termLabel(t)}${t.status ? ` (${t.status})` : ''}`,
  empty: 'There are no academic terms yet.',
  find: (t, text) => termMatches(t, text),
});

export const ADMIN_ACTIONS = [
  {
    id: 'set_account_status',
    roles: [ADM],
    description: 'Activate or deactivate a student\'s account',
    match: [['activate', 'deactivate', 'enable', 'disable', 'suspend', 'reactivate', 'block', 'unblock'], ['account', 'student', 'login']],
    examples: ['Deactivate the account of 49-10005'],
    params: [
      choiceParam({
        name: 'status',
        ask: 'Should the account be active or inactive?',
        choices: [
          { value: 'inactive', label: 'deactivate', words: ['deactivate', 'disable', 'suspend', 'block', 'inactive'] },
          { value: 'active', label: 'activate', words: ['activate', 'enable', 'reactivate', 'unblock', 'active'] },
        ],
      }),
      studentParam(),
    ],
    confirm: ({ status }, labels) => `${status === 'active' ? 'Activate' : 'Deactivate'} the account of ${labels.student}?${status === 'inactive' ? ' They will not be able to sign in.' : ''}`,
    run: async ({ student, status }) => {
      await setStudentAccountStatus(student.id, status);
      return { reply: `${student.fullName}'s account is now ${status}.` };
    },
  },
  {
    id: 'delete_course',
    roles: [ADM],
    description: 'Delete a course from the catalogue',
    match: [['delete', 'remove'], ['course']],
    examples: ['Delete course CSEN 999'],
    params: [courseParam(searchCatalogue, 'Which course should I delete? Say its code.')],
    confirm: (params, labels) => `Delete ${labels.course} from the catalogue? This cannot be undone.`,
    run: async ({ course }) => {
      await courseService.deleteCourse(course._id);
      return { reply: `${course.code} was deleted from the catalogue.`, navigate: '/catalogue' };
    },
  },
  {
    id: 'delete_term',
    roles: [ADM],
    description: 'Delete an academic term',
    match: [['delete', 'remove'], ['term', 'semester']],
    examples: ['Delete the Summer 2028/2029 term'],
    params: [termParam('term', 'Which term should I delete?', ['delete', 'remove', 'term'])],
    confirm: (params, labels) => `Delete the ${labels.term} term? This cannot be undone.`,
    run: async ({ term }) => {
      await termService.deleteTerm(term._id);
      return { reply: `The ${termLabel(term)} term was deleted.`, navigate: '/catalogue' };
    },
  },
  ...[
    ['publish_offering', true, ['publish', 'release', 'make visible', 'show'], 'Publish', 'published'],
    ['unpublish_offering', false, ['unpublish', 'hide', 'withdraw', 'take down'], 'Unpublish', 'unpublished'],
  ].map(([id, published, words, verb, done]) => ({
    id,
    roles: [ADM],
    description: `${verb} a course offering so students ${published ? 'can' : 'can no longer'} see it`,
    match: [words, ['offering', 'course']],
    examples: [`${verb} the CSEN 301 offering`],
    params: [offeringParam(`Which offering should I ${verb.toLowerCase()}?`, (o) => Boolean(o.published) !== published, `There are no ${published ? 'unpublished' : 'published'} offerings.`)],
    confirm: (params, labels) => `${verb} ${labels.offering}?`,
    run: async ({ offering }) => {
      await offeringService.setOfferingPublished(offering._id, published);
      return { reply: `${offering.course?.code} in ${termLabel(offering.term)} is now ${done}.` };
    },
  })),
  {
    id: 'delete_offering',
    roles: [ADM],
    description: 'Delete a course offering',
    match: [['delete', 'remove'], ['offering']],
    examples: ['Delete the CSEN 301 offering'],
    params: [offeringParam('Which offering should I delete?', () => true, 'There are no offerings.')],
    confirm: (params, labels) => `Delete ${labels.offering} and its slots? This cannot be undone.`,
    run: async ({ offering }) => {
      await offeringService.deleteOffering(offering._id);
      return { reply: 'The offering was deleted.' };
    },
  },
  {
    id: 'duplicate_offerings',
    roles: [ADM],
    description: 'Copy all course offerings from one term to another',
    match: [['copy', 'duplicate', 'clone', 'reuse'], ['offering', 'offerings']],
    examples: ['Copy the offerings from Spring 2026/2027 to Spring 2027/2028'],
    params: [
      termParam('source', 'Which term should I copy the offerings from?', ['from']),
      termParam('target', 'Which term should they be copied to?', ['to', 'into']),
    ],
    confirm: (params, labels) => (params.source._id === params.target._id ? null : `Copy all offerings from ${labels.source} to ${labels.target}?`),
    run: async ({ source, target }) => {
      if (source._id === target._id) return { reply: 'The source and target terms are the same, so nothing was copied.' };
      const result = await offeringService.duplicateOfferings({ sourceTermId: source._id, targetTermId: target._id });
      const summary = result?.summary || {};
      const conflicts = summary.conflicted ? ` ${summary.conflicted} copied offerings have slot clashes to fix.` : '';
      return {
        reply: `Offerings copied to ${termLabel(target)}: ${summary.created ?? 0} created, ${summary.skipped ?? 0} skipped because they already existed.${conflicts}`,
        navigate: '/catalogue',
      };
    },
  },
  {
    id: 'create_course',
    roles: [ADM],
    description: 'Add a new course to the catalogue',
    match: [['create', 'add', 'new'], ['course']],
    examples: ['Add a new course CSEN 999'],
    params: [
      {
        name: 'code',
        free: true,
        ask: 'What is the course code? For example CSEN 999.',
        extract: (text) => extractCourseCode(text),
        resolve: async (value) => {
          const code = extractCourseCode(value);
          if (!code) return { ask: 'Please say a course code such as CSEN 999.' };
          const { data } = await courseService.getCourses({ search: code });
          if ((data || []).some((c) => c.code.toUpperCase() === code)) return { error: `${code} already exists. Say "edit course ${code}" to change it.` };
          return { value: code, label: code };
        },
      },
      textParam({ name: 'name', ask: 'What is the course name?', markers: ['called', 'named'] }),
      numberParam('creditHours', 'How many credit hours?', { min: 1, max: 12 }),
      choiceParam({ name: 'courseType', ask: 'Is it a core, elective or humanities course?', choices: COURSE_TYPES }),
      choiceParam({ name: 'faculty', ask: 'Which faculty: MET, CS or DMET?', choices: ['MET', 'CS', 'DMET'].map((f) => ({ value: f, label: f, words: [f.toLowerCase()] })) }),
      numberParam('recommendedSemester', 'Which semester is it recommended for (1 to 10)?', { min: 1, max: 10 }),
      seasonsParam,
    ],
    confirm: (p, labels) => `Create ${p.code} ${p.name}: ${p.creditHours} credit hours, ${labels.courseType}, ${p.faculty}, semester ${p.recommendedSemester}, offered in ${labels.seasons}? Lecture, tutorial and lab hours can be set on the Catalogue page.`,
    run: async (p) => {
      await courseService.createCourse({
        code: p.code, name: p.name, creditHours: p.creditHours, courseType: p.courseType, faculty: p.faculty,
        major: 'All', recommendedSemester: p.recommendedSemester, offeringSeasons: p.seasons, prerequisites: [],
      });
      return { reply: `${p.code} was added to the catalogue.`, navigate: '/catalogue' };
    },
  },
  {
    id: 'edit_course',
    roles: [ADM],
    description: 'Change a course\'s name, credit hours, type, semester, offering seasons or description',
    match: [['edit', 'change', 'update', 'rename', 'set'], ['course', 'credit hours', 'semester of', 'seasons of', 'description of']],
    examples: ['Change the credit hours of CSEN 301 to 4'],
    params: [
      courseParam(async (query) => ({ items: (await courseService.getCourses({ search: query }))?.data || [] }), 'Which course? Say its code.'),
      choiceParam({ name: 'field', ask: 'What should I change: name, credit hours, type, recommended semester, offering seasons or description?', choices: COURSE_FIELDS }),
      {
        name: 'value',
        free: true,
        ask: 'What should the new value be?',
        extract: (text) => textAfter(text, ['to', 'into']),
        resolve: async (value, ctx, { field }) => {
          const text = String(value ?? '').trim();
          if (!text) return { ask: 'What should the new value be?' };
          if (field === 'creditHours' || field === 'recommendedSemester') {
            const n = extractNumber(text);
            const max = field === 'creditHours' ? 12 : 10;
            return Number.isFinite(n) && n >= 1 && n <= max ? { value: n, label: String(n) } : { ask: `Please say a number from 1 to ${max}.` };
          }
          if (field === 'courseType') {
            const type = COURSE_TYPES.find((t) => t.words.some((w) => normalize(text).includes(w)));
            return type ? { value: type.value, label: type.label } : { ask: 'Core, elective or humanities?' };
          }
          if (field === 'offeringSeasons') return seasonsParam.resolve(text);
          return { value: text, label: `"${text}"` };
        },
      },
    ],
    confirm: ({ course }, labels) => `Change the ${labels.field} of ${course.code} to ${labels.value}?`,
    run: async ({ course, field, value }) => {
      await courseService.updateCourse(course._id, { ...courseBody(course), [field]: value });
      return { reply: `${course.code} updated.`, navigate: '/catalogue' };
    },
  },
  guide({
    id: 'import_courses',
    roles: [ADM],
    description: 'Import many courses at once from a spreadsheet file',
    match: [['import', 'upload', 'bulk'], ['course', 'courses', 'catalogue', 'spreadsheet', 'csv', 'excel']],
    examples: ['Import courses from a file'],
    to: '/admin/courses/import',
    reply: 'I opened course import: choose your file, check the validation preview, then import.',
  }),
  {
    id: 'create_term',
    roles: [ADM],
    description: 'Create an academic term with its dates and deadlines',
    match: [['create', 'add', 'new'], ['term', 'semester']],
    examples: ['Create the Spring 2027/2028 term'],
    params: [
      choiceParam({ name: 'season', ask: 'Which season: Winter, Spring or Summer?', choices: SEASONS }),
      {
        name: 'academicYear',
        free: true,
        ask: 'Which academic year? For example 2027/2028.',
        extract: (text) => /\b(20\d{2})\s*[/-]\s*(20\d{2})\b/.exec(text)?.slice(1).join('/') || null,
        resolve: async (value) => {
          const m = /\b(20\d{2})\s*[/-]?\s*(20\d{2})?\b/.exec(String(value || ''));
          if (!m) return { ask: 'Please say the academic year, for example 2027/2028.' };
          const year = `${m[1]}/${m[2] || Number(m[1]) + 1}`;
          return Number(year.split('/')[1]) === Number(year.split('/')[0]) + 1 ? { value: year, label: year } : { ask: 'The second year must follow the first, for example 2027/2028.' };
        },
      },
      ...TERM_DATES.map(([name, ask]) => dateParam(name, ask)),
    ],
    confirm: (p, labels) => `Create ${p.season} ${p.academicYear}: term ${labels.termStart} to ${labels.termEnd}, teaching ${labels.teachingStart} to ${labels.teachingEnd}, advising deadline ${labels.advisingDeadline}, swap deadline ${labels.normalSwapDeadline}?`,
    run: async (p) => {
      await termService.createTerm({
        season: p.season,
        academicYear: p.academicYear,
        dates: Object.fromEntries(TERM_DATES.map(([name]) => [name, p[name]])),
      });
      return { reply: `The ${p.season} ${p.academicYear} term was created.`, navigate: '/catalogue' };
    },
  },
  {
    id: 'change_term_date',
    roles: [ADM],
    description: 'Change one date or deadline of an academic term',
    match: [['change', 'move', 'extend', 'set', 'update', 'postpone'], ['deadline', 'term start', 'term end', 'teaching start', 'teaching end', 'term date']],
    examples: ['Extend the advising deadline of Spring 2026/2027'],
    params: [
      termParam('term', 'Which term?', ['of', 'for']),
      choiceParam({
        name: 'field',
        ask: 'Which date: term start, term end, teaching start, teaching end, advising deadline or swap deadline?',
        choices: TERM_DATES.map(([value, , label]) => ({ value, label, words: [label, ...(value === 'normalSwapDeadline' ? ['swap'] : value === 'advisingDeadline' ? ['advising'] : [])] })),
      }),
      dateParam('date', 'What is the new date?'),
    ],
    confirm: ({ term }, labels) => `Set the ${labels.field} of ${termLabel(term)} to ${labels.date}?`,
    run: async ({ term, field, date }) => {
      const dates = Object.fromEntries(TERM_DATES.map(([name]) => [name, term.dates?.[name]]));
      await termService.updateTerm(term._id, { dates: { ...dates, [field]: date } });
      return { reply: `The ${termLabel(term)} ${TERM_DATES.find(([name]) => name === field)[2]} is now ${date}.` };
    },
  },
  guide({
    id: 'open_offering_form',
    roles: [ADM],
    description: 'Open the course offering form to edit instructors or eligible groups',
    match: [['open', 'show'], ['offering form', 'instructors', 'eligible groups']],
    examples: ['Open the offering form'],
    to: '/catalogue/offerings/new',
    reply: 'I opened the offering form. I can also create offerings and add, move or remove their slots for you.',
  }),
];
