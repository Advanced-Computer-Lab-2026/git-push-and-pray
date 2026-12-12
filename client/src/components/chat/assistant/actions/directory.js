import { directoryOptions, filterFields, filterValue } from '../../../students/directoryFilters';
import { apiClient } from '../../../../services/apiClient';
import { getStudents } from '../../../../services/studentService';
import { ADM, ADV, CO, studentParam } from './helpers';
import { extractNumber, extractStudentId } from '../commandParser';

const roles = [ADV, CO, ADM];
const pathFor = (role) => role === ADV ? '/advisor/students' : '/students';
const escape = (text) => text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const fieldNames = {
  currentSemester: 'current semester|semester', major: 'major', advisor: 'assigned advisor|advisor',
  advisorId: 'assigned advisor|advisor', academicStanding: 'academic standing|standing',
  studentType: 'student type', accountStatus: 'account status', workflowStatus: 'workflow status',
  blockingStep: 'blocking step', advisingReason: 'advising reason', scheduleStatus: 'schedule status',
  pendingRequestType: 'pending request type',
};

async function availableFilters(role) {
  if (role !== ADV) return directoryOptions((await getStudents()).data);
  const { data: { data } } = await apiClient.get('/advisor/students/filter-options');
  const pairs = (items) => items.map((item) => [item, item]);
  return {
    advisorId: data.advisors.flatMap((a) => [[a.id, a.name], ...(a.isMe ? [[a.id, 'my assigned'], [a.id, 'my advisees'], [a.id, 'my students']] : [])]),
    major: pairs(data.majors), advisingReason: pairs(data.advisingReasons),
    scheduleStatus: pairs(data.scheduleStatuses), pendingRequestType: pairs(data.pendingRequestTypes),
  };
}

export function directoryQuery(text, options) {
  let rest = text.trim().replace(/[?.!]$/, '');
  rest = rest.replace(/\bsemester (one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, (_, word) => 'semester ' + extractNumber(word));
  const params = new URLSearchParams();
  const named = /\b(?:named|called)\s+(.+?)(?=\s+(?:in|with|where|by|semester)\s+|$)/i.exec(rest);
  if (named) rest = rest.replace(named[0], ' ');
  const candidates = Object.entries(options).flatMap(([key, entries]) => entries.map(([value, label]) => ({
    key, value, phrase: key === 'studentType' ? String(label).replace(/ student$/i, '') : String(label),
  }))).sort((a, b) => b.phrase.length - a.phrase.length);
  for (const explicit of [true, false]) {
    for (const { key, value, phrase } of candidates) {
      if (params.has(key) || (!explicit && /^\d+$/.test(phrase))) continue;
      const prefix = explicit ? '(?:' + fieldNames[key] + ')\\s*(?:is |of |[=:] *)?' : '';
      const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + prefix + escape(phrase) + '(?![\\p{L}\\p{N}])', 'iu');
      if (pattern.test(rest)) {
        params.set(key, value);
        rest = rest.replace(pattern, ' ');
      }
    }
  }
  rest = rest.replace(/^(?:please )?(?:search(?: for)?|filter|find|show(?: me)?|list|look up)\s*/i, '')
    .replace(/\b(?:the directory|directory|students?|advisees|with|whose|who are|majoring in|accounts?|in|by|and|all|for|named|called|where|is|of|my)\b/gi, ' ')
    .replace(/[,;:]/g, ' ').replace(/\s+/g, ' ').trim();
  const query = [named?.[1], rest].filter(Boolean).join(' ');
  if (query) params.set('q', query);
  return params;
}

/** Runs the same search and filters the directory page uses, so the chat can say what it found. */
async function findStudents(query, role) {
  const params = new URLSearchParams(query);
  if (role === ADV) {
    const { data } = await apiClient.get('/advisor/students', { params: { ...Object.fromEntries(params), page: 1, limit: 5 } });
    const students = data?.data?.students || [];
    return { students, total: data?.data?.pagination?.total ?? students.length };
  }
  const all = (await getStudents())?.data;
  const list = Array.isArray(all) ? all : [];
  const q = (params.get('q') || '').toLowerCase();
  const hits = list.filter((s) => (!q || [s.studentId, s.fullName, s.email].some((v) => String(v || '').toLowerCase().includes(q)))
    && filterFields.every(({ key }) => !params.get(key) || filterValue(s, key) === params.get(key)));
  return { students: hits.slice(0, 5), total: hits.length };
}

const LABELS = { q: 'matching', advisorId: 'advisor', ...Object.fromEntries(filterFields.map(({ key, label }) => [key, label.toLowerCase()])) };
const LABEL_EXTRA = { advisingReason: 'advising reason', scheduleStatus: 'schedule status', pendingRequestType: 'pending request' };
function describe(query, options) {
  return [...new URLSearchParams(query)].map(([key, value]) => {
    const shown = options?.[key]?.find(([id]) => String(id) === value)?.[1] ?? value;
    return key === 'q' ? `matching "${shown}"` : `${LABELS[key] || LABEL_EXTRA[key] || key}: ${shown}`;
  }).join(', ');
}

function detailQuery(text) {
  const id = extractStudentId(text.replace(/(\d{2})\s+(?:dash\s+)?(\d{4,5})/g, '$1-$2'));
  if (id) return id;
  const rest = text.replace(/^(?:please )?(?:open|view|show(?: me)?|look up)\s+/i, '');
  if (rest === text) return null;
  return rest.replace(/^the\s+/i, '').replace(/^(?:student|advisee)\s+/i, '')
    .replace(/^(?:details|profile|record)(?: page)?(?:\s+(?:for|of))?\s*/i, '')
    .replace(/^student\s+/i, '').replace(/(?:['’]s)?\s+(?:profile|details|record)$/i, '').replace(/[?.!]$/, '').trim() || null;
}

export const DIRECTORY_ACTIONS = [
  {
    id: 'search_students', roles,
    description: 'Find students by name, ID or email and filter the student directory',
    match: [['find', 'search', 'filter', 'show', 'list'], ['student', 'students', 'student directory', 'advisees', 'student named']],
    examples: ['Filter students by major', 'Find students named Ahmed'],
    params: [{
      name: 'criteria', free: true, extract: (text) => text,
      resolve: async (value, ctx) => {
        const text = String(value || '');
        const options = await availableFilters(ctx.role);
        const missing = Object.keys(options).find((key) => new RegExp('\\b(?:' + fieldNames[key] + ')[?.!]?$', 'i').test(text));
        if (missing) {
          const prefix = directoryQuery(text.replace(new RegExp('(?:' + fieldNames[missing] + ')[?.!]?$', 'i'), ''), options);
          const choices = options[missing].map(([id, label]) => {
            const params = new URLSearchParams(prefix);
            params.set(missing, id);
            return { value: params.toString(), label: String(label) };
          });
          return choices.length ? { ask: 'Which ' + missing.replace(/([A-Z])/g, ' $1').toLowerCase() + '?', options: choices } : { error: 'There are no values available for this filter.' };
        }
        const query = directoryQuery(text, options).toString();
        return { value: query, label: describe(query, options) };
      },
    }],
    run: async ({ criteria }, ctx, labels = {}) => {
      const navigate = pathFor(ctx.role) + (criteria ? '?' + criteria : '');
      const what = labels.criteria ? ` (${labels.criteria})` : '';
      let found;
      try {
        found = await findStudents(criteria, ctx.role);
      } catch {
        return { reply: `Opening the student directory${what}.`, navigate };
      }
      if (!found.total) return { reply: `No students match${what || ' that search'}. I opened the directory so you can change the filters.`, navigate };
      const lines = found.students.map((s, i) => `${i + 1}. ${s.fullName} (${s.studentId})${s.major ? `, ${s.major}` : ''}${s.currentSemester ? `, semester ${s.currentSemester}` : ''}`);
      const more = found.total > found.students.length ? `\n…and ${found.total - found.students.length} more on the page.` : '';
      return {
        reply: `I found ${found.total} student${found.total === 1 ? '' : 's'}${what}:\n${lines.join('\n')}${more}\n\nSay "open" and a name or number to see their details.`,
        navigate,
        suggestions: found.students.map((s) => ({ label: `Open ${s.fullName}`, command: `open student ${s.studentId}` })),
      };
    },
  },
  {
    id: 'open_student_details', roles,
    description: 'Open a student profile by name, email or student ID',
    match: [['open', 'view', 'show', 'look up'], ['student details', 'student profile', 'student record', 'details for', 'profile for', 'details of', 'profile of', 'student ', 'advisee ', 's profile', 's details', 's record']],
    examples: ['Open student details for 49-10005'],
    params: [{ ...studentParam(), extract: detailQuery }],
    run: async ({ student }, ctx) => {
      const path = pathFor(ctx.role);
      const params = new URLSearchParams(window.location.pathname === path ? window.location.search : '');
      params.delete('details');
      const normal = ctx.role !== ADV && student.studentType === 'Normal Student';
      const id = ctx.role === ADV ? student.studentId : student.id || student.studentId;
      if (normal) params.set('details', id);
      const suffix = params.size ? '?' + params : '';
      return { reply: 'Opening details for ' + student.fullName + '.', navigate: (normal ? path : path + '/' + encodeURIComponent(id)) + suffix };
    },
  },
];

const PAGE_WORDS = /\b(?:my|wallet|notifications?|schedule|transcript|dashboard|settings|calendar|catalogue|page|tab|home)\b/i;
const ID_ONLY = /^(?:please )?(?:who is|who's|open|view|show(?: me)?|look up|find|go to|details (?:for|of))?\s*(?:the )?(?:student\s+)?(\d{2})[- ](\d{4,5})(?:['’]s)?(?:\s+(?:profile|details|record|page|info))?$/i;
const POSSESSIVE = /^(?:please )?(?:open|view|show(?: me)?|go to|take me to|pull up)?\s*(?:the )?(?:student\s+)?([\p{L}][\p{L} .'-]*?)['’]s?\s+(?:profile|details|record|page|info|information)(?: page)?$/iu;
const OPEN_NAMED = /^(?:please )?(?:open|view|go to|take me to|pull up)\s+(?:the )?(?:student|advisee)\s+([\p{L}][\p{L} .'-]+)$/iu;
const LOOK_FOR = /^(?:please )?(?:search for|look for|look up|find|search)\s+(?:a |the |all )?(?:students? |advisees? )?(?:named |called )?([\p{L}][\p{L} .'-]+|\d{2}[- ]\d{4,5})$/iu;
const CLEAR = /^(?:please )?(?:clear|reset|remove)(?: all)?(?: the)?(?: student)? (?:filters?|search)$|^(?:show|list) (?:me )?(?:all|every) (?:the )?(?:students|advisees)$/i;
const ACCOUNT_STATE = /\b(?:in)?active (?:student )?accounts?\b|\baccounts? (?:that are |which are )?(?:in)?active\b/i;
const OPEN_ANY = /^(?:please )?(?:open|view|show me|pull up|go to)\s+([\p{L}][\p{L} .'-]{1,60})$/iu;
const POPULATION = /\b(?:students?|advisees|accounts?)\b/i;

/**
 * Student-directory requests that the general phrase rules miss: a bare student ID, "Nada's profile",
 * "look for Omar", "students on probation", "clear the filters". Staff roles only.
 */
export async function directoryIntent(text, role, { late = false } = {}) {
  if (!roles.includes(role)) return null;
  const clean = String(text || '').trim().replace(/[?.!]+$/, '');
  const onDirectory = window.location.pathname.startsWith(pathFor(role));
  if (!late) {
    const id = ID_ONLY.exec(clean);
    if (id) return { id: 'open_student_details', text: `open student ${id[1]}-${id[2]}` };
    const owner = POSSESSIVE.exec(clean);
    if (owner && !/^(?:my|me|your|the|this|that|his|her|their)$/i.test(owner[1].trim())) return { id: 'open_student_details', text: `open ${owner[1].trim()}` };
    if (CLEAR.test(clean)) return { id: 'search_students', text: 'list students' };
    if (ACCOUNT_STATE.test(clean)) return { id: 'search_students', text: clean.replace(/accounts?/i, 'students') };
    return null;
  }
  const named = OPEN_NAMED.exec(clean);
  if (named) return { id: 'open_student_details', text: `open ${named[1]}` };
  if (onDirectory && /^(?:please )?(?:filter by|search for|find|narrow (?:by|to))\b/i.test(clean)) {
    return { id: 'search_students', text: clean.replace(/^(?:please )?narrow (?:by|to) /i, 'filter by ') };
  }
  if (onDirectory && /^(?:please )?(?:open|view) (?:\d{2}[- ]\d{4,5}|[\p{L}][\p{L} .'-]+)$/iu.test(clean)) return { id: 'open_student_details', text: clean };
  const look = LOOK_FOR.exec(clean);
  if (look && !PAGE_WORDS.test(look[1])) return { id: 'search_students', text: `find students named ${look[1]}` };
  if (POPULATION.test(clean) && !PAGE_WORDS.test(clean)) return { id: 'search_students', text: clean };
  // "open Nada Elbeheiry": only treated as a student when such a student exists.
  const any = OPEN_ANY.exec(clean);
  if (any && !PAGE_WORDS.test(any[1])) {
    const found = await findStudents(new URLSearchParams({ q: any[1].trim() }).toString(), role).catch(() => ({ total: 0 }));
    if (found.total) return { id: 'open_student_details', text: `open ${any[1].trim()}` };
  }
  return null;
}
