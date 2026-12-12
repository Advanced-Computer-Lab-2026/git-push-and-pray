import { ROLES } from '../../../../constants/roles';
import { apiClient } from '../../../../services/apiClient';
import { getStudents } from '../../../../services/studentService';
import { extractChoice, extractCourseCode, extractStudentId, normalize } from '../commandParser';

/*
  Building blocks shared by the "Do it for me" action modules.

  Action shape:
    id, roles, description (also sent to the language-model fallback), match (word groups),
    examples, params: [{ name, ask, free?, when?(params), extract(text), resolve(value, ctx, params) }],
    prepare(params, ctx) -> optional { stop: reply } before confirming,
    confirm(params, labels) -> question, or null for read-only actions,
    run(params, ctx) -> { reply, navigate? }

  resolve() returns { value, label } when the value is usable, { ask, options } to make the user
  choose, or { error } to explain why the action cannot go on.
*/

export const S = ROLES.ADVISING_STUDENT;
export const N = ROLES.NORMAL_STUDENT;
export const ADV = ROLES.ADVISOR;
export const CO = ROLES.COORDINATOR;
export const ADM = ROLES.ADMINISTRATOR;
export const ALL = Object.values(ROLES);

export const option = (value, label) => ({ value, label });
export const many = (items, ask) => (items.length === 1 ? { value: items[0].value, label: items[0].label } : { ask, options: items });
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const egp = (amount) => `${Number(amount || 0).toLocaleString('en-GB')} EGP`;

/** The text after one of the markers, e.g. textAfter("reject it because late", ['because']) -> "late". */
export const textAfter = (text, markers) => {
  const match = new RegExp(`\\b(?:${markers.join('|')})\\b[:,]?\\s+(.+)$`, 'i').exec(String(text || ''));
  return match ? match[1].trim() : null;
};

const SKIP = /^(skip|none|nothing|no note|no reason|no comment|leave it empty|empty)$/;

/** Required or optional free text (a response note, a reason, a message). */
export const textParam = ({ name = 'note', ask, markers = ['because', 'saying', 'note', 'reason', 'with the note'], optional = () => false, when }) => ({
  name,
  free: true,
  when,
  ask,
  extract: (text) => textAfter(text, markers),
  resolve: async (value, ctx, params) => {
    const text = String(value ?? '').trim();
    if (optional(params) && SKIP.test(normalize(text))) return { value: '', label: 'no note' };
    if (text) return { value: text, label: text };
    return optional(params) ? { ask: `${ask} (or say "skip")`, final: true } : { ask };
  },
});

/** Picks one item from a list the user is allowed to see. */
export const listParam = ({ name, ask, load, label, empty, find, extract = () => null, free = true, when, limit = 8 }) => ({
  name,
  ask,
  free,
  when,
  extract,
  resolve: async (value, ctx, params) => {
    const items = await load(ctx, params);
    if (!items.length) return { error: typeof empty === 'function' ? empty(params) : empty };
    let options = items.map((item) => option(item, label(item)));
    if (value !== null && value !== undefined && value !== '' && find) {
      const hits = options.filter((o) => find(o.value, String(value)));
      if (hits.length) options = hits;
    }
    return many(options.slice(0, limit), ask);
  },
});

/** A choice between a few fixed values, e.g. approve / reject. */
export const choiceParam = ({ name, ask, choices, when }) => ({
  name,
  ask,
  when,
  extract: (text) => extractChoice(text, choices),
  resolve: async (value) => {
    const choice = choices.find((c) => c.value === value);
    return choice ? { value, label: choice.label } : { ask, options: choices.map((c) => option(c.value, c.label)) };
  },
});

export const DECISION_CHOICES = [
  { value: 'approve', label: 'approve', words: ['approve', 'accept', 'allow', 'grant'] },
  { value: 'reject', label: 'reject', words: ['reject', 'decline', 'deny', 'refuse'] },
];
export const decisionParam = (ask = 'Should I approve or reject it?') => choiceParam({ name: 'decision', ask, choices: DECISION_CHOICES });
export const decisionWords = DECISION_CHOICES.flatMap((c) => c.words);

/** "approve" -> "Approve", for confirmation questions. */
export const title = (word) => String(word || '').charAt(0).toUpperCase() + String(word || '').slice(1);

/** True when the reply text names this course code or contains these words. */
export const mentions = (text, ...values) => {
  const clean = normalize(text);
  return values.filter(Boolean).some((v) => clean.includes(normalize(v)));
};

// ---- Students (staff only) ----

async function searchStudents(query, ctx) {
  if (ctx.role === ADV) {
    const { data } = await apiClient.get('/advisor/students', { params: { q: query, limit: 8 } });
    return (data.data?.students || []).map((s) => ({ ...s, id: s.id || s._id }));
  }
  const res = await getStudents({ search: query });
  return Array.isArray(res?.data) ? res.data : [];
}

/** A student the signed-in advisor, coordinator or administrator can see, found by ID or name. */
export const studentParam = (ask = 'Which student? Say their student ID, for example 49-10005, or their name.') => ({
  name: 'student',
  free: true,
  ask,
  extract: (text) => extractStudentId(text),
  resolve: async (value, ctx) => {
    const query = String(value || '').trim();
    if (!query) return { ask };
    const students = await searchStudents(extractStudentId(query) || query, ctx);
    const exact = students.find((s) => s.studentId === query) || students.find((s) => normalize(s.fullName) === normalize(query));
    const found = exact ? [exact] : students;
    if (!found.length) return { ask: `I could not find a student matching "${query}". Say their student ID, for example 49-10005.` };
    return many(found.slice(0, 6).map((s) => option(s, `${s.fullName} (${s.studentId})`)), 'Which student do you mean?');
  },
});

// ---- Courses ----

/** Resolves a course code or name with a search function that returns { items }. */
export async function resolveCourse(value, search) {
  const query = extractCourseCode(value) || String(value || '').trim();
  if (!query) return { ask: 'Which course? You can say the course code, for example CSEN 301.' };
  const { items } = await search(query);
  if (!items.length) return { error: `I could not find a course matching "${query}".` };
  const exact = items.find((c) => c.code.toUpperCase() === query.toUpperCase());
  if (exact) return { value: exact, label: `${exact.code} ${exact.name}` };
  return many(items.slice(0, 6).map((c) => option(c, `${c.code} ${c.name}`)), 'Which of these courses do you mean?');
}

export const courseParam = (search, ask) => ({
  name: 'course',
  free: true,
  ask,
  extract: (text) => extractCourseCode(text),
  resolve: (value) => resolveCourse(value, search),
});

// ---- Terms ----

export const termLabel = (term) => (term ? `${term.season} ${term.academicYear}` : 'unknown term');

/** True when the text names this term ("spring 2026/2027", "summer 2027"). */
export function termMatches(term, text) {
  const clean = normalize(text);
  const season = normalize(term.season);
  const years = String(term.academicYear || '').split('/');
  const hasSeason = clean.includes(season);
  const hasYear = years.some((year) => year && clean.includes(year));
  const anySeason = /\b(spring|summer|winter|fall|autumn)\b/.test(clean);
  return (hasSeason || !anySeason) && (hasYear || !/\d{4}/.test(clean)) && (hasSeason || hasYear);
}

/** Opens a page where a task needs a form or editor that is not sensible to fill by voice. */
export const guide = ({ id, roles, description, match, examples, to, reply, params = [] }) => ({
  id,
  roles,
  description,
  match,
  examples,
  params,
  confirm: null,
  run: async (params) => ({
    reply: typeof reply === 'function' ? reply(params) : reply,
    navigate: typeof to === 'function' ? to(params) : to,
  }),
});
