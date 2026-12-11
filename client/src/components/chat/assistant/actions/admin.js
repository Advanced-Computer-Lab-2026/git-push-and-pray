import { courseService } from '../../../../services/courseService';
import { offeringService } from '../../../../services/offeringService';
import { setStudentAccountStatus } from '../../../../services/studentService';
import { termService } from '../../../../services/termService';
import { extractCourseCode } from '../commandParser';
import { ADM, choiceParam, courseParam, guide, listParam, studentParam, termLabel, termMatches, textAfter } from './helpers';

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
  guide({
    id: 'create_course',
    roles: [ADM],
    description: 'Create or edit a course in the catalogue',
    match: [['create', 'add', 'new', 'edit', 'update'], ['course']],
    examples: ['Add a new course'],
    to: '/catalogue',
    reply: 'A course has many fields (hours, type, prerequisites), so I opened the catalogue: press "Add course", or "Edit" next to an existing one.',
  }),
  guide({
    id: 'import_courses',
    roles: [ADM],
    description: 'Import many courses at once from a spreadsheet file',
    match: [['import', 'upload', 'bulk'], ['course', 'courses', 'catalogue', 'spreadsheet', 'csv', 'excel']],
    examples: ['Import courses from a file'],
    to: '/admin/courses/import',
    reply: 'I opened course import: choose your file, check the validation preview, then import.',
  }),
  guide({
    id: 'create_term',
    roles: [ADM],
    description: 'Create or edit an academic term and its dates',
    match: [['create', 'add', 'new', 'edit', 'update', 'change'], ['term', 'semester', 'term dates', 'deadline']],
    examples: ['Create a new term'],
    to: '/catalogue',
    reply: 'A term needs several dates, so I opened the catalogue: open the Terms tab and press "Add term", or "Edit" next to a term.',
  }),
  guide({
    id: 'create_offering',
    roles: [ADM],
    description: 'Create a course offering, or edit its slots',
    match: [['create', 'add', 'new', 'offer', 'edit'], ['offering', 'slots']],
    examples: ['Create a new offering'],
    to: '/catalogue/offerings/new',
    reply: 'I opened the offering form: pick the course and term, then add its lecture, tutorial and lab slots.',
  }),
];
