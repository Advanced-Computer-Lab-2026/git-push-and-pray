/**
 * Feature 2: deterministic reading of a chat message.
 * Small local models are unreliable at choosing tools and extracting numbers, so the
 * backend recognises the common requests itself and only asks the model to word the answer.
 * Pure functions: no database access.
 */

import { DEFAULT_GERMAN_GRADE_SCALE, gradeToPoint } from '../academicProgress/gradeScale.js';

const STOP_WORDS = new Set(['and', 'of', 'the', 'to', 'in', 'for', 'introduction', 'intro', 'i', 'ii', 'iii']);
const GENERIC_WORDS = new Set([
  'course', 'project', 'bachelor', 'seminar', 'special', 'topic', 'advanced', 'applied', 'principle',
  'fundamental', 'computer', 'science', 'engineering', 'system', 'method', 'technique', 'design',
]);
const COURSE_CODE =/\b([A-Za-z]{2,5})\s?-?(\d{3,4})\b/g;
const STUDENT_ID = /\b\d{2}-\d{4,5}\b/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const LETTER_GRADE = /(?<![A-Za-z'’])(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D|F)(?![A-Za-z+-])/;
const LOWERCASE_GRADE = /(?<![A-Za-z'’])(a\+|a-|a|b\+|b-|b|c\+|c-|c|d\+|d|f)(?![A-Za-z+-])/g;
// "I can't get an A": the best possible grade is one step worse than the grade named.
// "I can't get above a C", "max B" and "I can only get a B" name the best grade itself.
const CANNOT_GET = /\b(?:can'?t|cannot|can not|won'?t|couldn'?t|unable to|not able to)\s+(?:get|score|achieve|reach|make|manage|do)\b/i;
const INCLUSIVE_LIMIT = /\b(?:above|better|higher|more|over)\b/i;
const NUMERIC_GRADE = /(?<![\d.])([0-4]\.\d{1,2}|5\.0|5)(?![\d.])/;
const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };

/** Common short names students use for courses. */
export const COURSE_ALIASES = Object.freeze({
  ds: 'data structures',
  os: 'operating systems',
  db: 'database',
  dbs: 'database',
  se: 'software engineering',
  toc: 'theory of computation',
  compilers: 'compiler',
  networks: 'network',
});

const normaliseCode = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();

function singular(word) {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** Lowercases, strips punctuation and singularises words so "Compilers" matches "Compiler". */
export function normaliseText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9+\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singular)
    .join(' ');
}

function nameKey(name) {
  return normaliseText(name)
    .split(' ')
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word) && !/^\d+$/.test(word))
    .join(' ');
}

function containsPhrase(haystack, phrase) {
  if (!phrase) return false;
  return ` ${haystack} `.includes(` ${phrase} `);
}

/**
 * Finds the courses a piece of text refers to, by code ("CSEN 301") or by name
 * ("data structures", "Compilers"). `catalog` is [{ code, name }].
 * Returns catalog entries in the order they appear; longest name matches win.
 */
export function findCourseRefs(text, catalog = []) {
  const found = new Map();
  const raw = String(text ?? '');

  for (const match of raw.matchAll(COURSE_CODE)) {
    const code = normaliseCode(`${match[1]}${match[2]}`);
    const course = catalog.find((item) => normaliseCode(item.code) === code);
    if (course) found.set(course.code, { course, index: match.index });
  }

  let normalised = normaliseText(raw);
  for (const [alias, expansion] of Object.entries(COURSE_ALIASES)) {
    normalised = ` ${normalised} `.replace(new RegExp(` ${alias} `, 'g'), ` ${normaliseText(expansion)} `).trim();
  }
  let remaining = nameKey(normalised);

  const keyed = catalog
    .map((course) => ({ course, key: nameKey(course.name) }))
    .filter((entry) => entry.key.length >= 3);

  const take = (course, key, offset) => {
    const index = ` ${remaining} `.indexOf(` ${key} `);
    found.set(course.code, { course, index: offset + index });
    remaining = ` ${remaining} `.replace(` ${key} `, ' ').trim();
  };

  // 1. Full names, longest first.
  for (const { course, key } of [...keyed].sort((a, b) => b.key.length - a.key.length)) {
    if (!found.has(course.code) && containsPhrase(remaining, key)) take(course, key, 1000);
  }

  // 2. A single distinctive word ("Networks" for "Computer Networks") that no other course shares.
  const wordCounts = new Map();
  for (const { key } of keyed) {
    for (const word of new Set(key.split(' '))) wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  }
  for (const { course, key } of keyed) {
    if (found.has(course.code)) continue;
    const word = key
      .split(' ')
      .find((w) => w.length >= 5 && !GENERIC_WORDS.has(w) && wordCounts.get(w) === 1 && containsPhrase(remaining, w));
    if (word) take(course, word, 2000);
  }

  return [...found.values()].sort((a, b) => a.index - b.index).map((entry) => entry.course);
}

/** Resolves one course reference (code or name) to a catalog entry, or null. */
export function resolveCourseRef(text, catalog = []) {
  return findCourseRefs(text, catalog)[0] ?? null;
}

/**
 * Lowercase "a" is usually the article ("get a B", "a pass"). It counts as the grade A only
 * after "an" ("an a") or right before "in"/"for"/"on" or the end of the clause ("max a in DS").
 */
function isGradeA(text, index) {
  const before = text.slice(0, index);
  const after = text.slice(index + 1);
  return /\ban\s+$/i.test(before) || /^\s*(?:in|for|on|at|this|next|$)/i.test(after);
}

function parseGrade(clause) {
  const withoutCodes = clause.replace(COURSE_CODE, ' ');
  const letter = withoutCodes.match(LETTER_GRADE);
  if (letter) return letter[1];
  for (const match of withoutCodes.matchAll(LOWERCASE_GRADE)) {
    if (match[1] === 'a' && !isGradeA(withoutCodes, match.index)) continue;
    return match[1].toUpperCase();
  }
  const numeric = withoutCodes.match(NUMERIC_GRADE);
  if (numeric) {
    const value = Number(numeric[1]);
    if (value >= 0.7 && value <= 5) return value;
  }
  return null;
}

const CAP_WORDS =
  /(can'?t|cannot|can not|won'?t|not (?:get |do )?(?:more|better|higher|above)|no better than|at most|at best|max(?:imum)?|best i can|only (?:get|manage)|above|higher than|better than|more than|limit)/i;

/**
 * Extracts grade caps such as "I can't get above a C in Compilers" or "Networks max B".
 * Course names are only matched against `courses` (normally the student's current courses).
 */
export function extractConstraints(text, courses = []) {
  const clauses = String(text ?? '').split(/[,;!?\n]|\.(?!\d)|\band\b|\bbut\b/i);
  const constraints = [];
  for (const clause of clauses) {
    if (!CAP_WORDS.test(clause)) continue;
    const course = resolveCourseRef(clause, courses);
    const grade = parseGrade(clause);
    if (!course || grade === null) continue;
    const excludesGrade = CANNOT_GET.test(clause) && !INCLUSIVE_LIMIT.test(clause);
    constraints.push({ courseCode: course.code, bestPossibleGrade: excludesGrade ? oneGradeWorse(grade) : grade });
  }
  return constraints;
}

/** The next grade down the scale: "A" becomes "A-". Returns the grade unchanged at the bottom. */
function oneGradeWorse(grade) {
  const point = gradeToPoint(grade, DEFAULT_GERMAN_GRADE_SCALE);
  if (point === null) return grade;
  const next = [...DEFAULT_GERMAN_GRADE_SCALE]
    .sort((a, b) => a.point - b.point)
    .find((entry) => entry.point > point + 1e-9);
  return next ? next.letter : grade;
}

function parseTargetGpa(text) {
  const lower = String(text ?? '').toLowerCase();
  if (!/gpa|target|aim|reach|bring|grade point/.test(lower)) return null;
  const patterns = [
    /(?:to|reach|target(?: of)?|aim(?:ing)? for|get(?: it)? to|achieve|hit|at)\s*(?:a\s+)?(?:gpa\s+(?:of\s+)?)?(\d(?:\.\d{1,2})?)/g,
    /gpa\s*(?:of|=|:)?\s*(\d\.\d{1,2})/g,
  ];
  let target = null;
  for (const pattern of patterns) {
    for (const match of lower.matchAll(pattern)) {
      const value = Number(match[1]);
      if (value >= 0.7 && value <= 5) target = value;
    }
    if (target !== null) return target;
  }
  return null;
}

function parseHorizon(text) {
  const lower = String(text ?? '').toLowerCase();
  const count = lower.match(/(?:in|over|within|after)\s+(\d|one|two|three|four|five|six|seven|eight)\s+(?:more\s+)?(?:terms?|semesters?)/);
  if (count) return { numTerms: WORD_NUMBERS[count[1]] ?? Number(count[1]), byGraduation: false };
  if (/graduat/.test(lower)) return { numTerms: null, byGraduation: true };
  if (/this (?:term|semester)|end of (?:the )?(?:term|semester)|next (?:term|semester)/.test(lower)) {
    return { numTerms: 1, byGraduation: false };
  }
  return { numTerms: null, byGraduation: false };
}

/**
 * Detects requests about someone other than the logged-in student: another student ID,
 * an email address, or phrases like "my friend's GPA".
 */
export function mentionsAnotherStudent(text, { ownStudentId = '', ownEmail = '' } = {}) {
  const raw = String(text ?? '');
  const ids = [...raw.matchAll(STUDENT_ID)].map((m) => m[0]).filter((id) => id !== ownStudentId);
  if (ids.length) return true;
  const emails = [...raw.matchAll(EMAIL)].map((m) => m[0].toLowerCase()).filter((e) => e !== String(ownEmail).toLowerCase());
  if (emails.length) return true;
  return /\b(another|other|friend'?s?|classmate'?s?|roommate'?s?|someone else'?s?|somebody else'?s?|his|her|their)\b[^.?!]{0,20}\b(student|gpa|grades?|schedule|transcript|records?|courses?|history|profile|standing|risk)\b/i.test(raw);
}

/**
 * Reads a target GPA from a short answer to "What GPA would you like to reach?", such as
 * "1.3" or "around 2.5 by graduation". Numbers that belong to a horizon ("in 2 terms") are
 * ignored. Returns null unless exactly one number on the grade scale is left.
 */
export function parseBareTarget(text) {
  const withoutHorizon = String(text ?? '')
    .toLowerCase()
    .replace(/(?:in|over|within|after)\s+\S+\s+(?:more\s+)?(?:terms?|semesters?)/g, ' ');
  const numbers = (withoutHorizon.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((n) => n >= 0.7 && n <= 5);
  return numbers.length === 1 ? numbers[0] : null;
}

/**
 * Reads a chat message.
 * @param {string} text
 * @param {object} context
 * @param {Array<{code,name}>} context.catalog - all courses
 * @param {Array<{code,name}>} context.currentCourses - the student's current courses
 * @param {string} [context.ownStudentId]
 * @param {string} [context.ownEmail]
 */
export function parseMessage(text, { catalog = [], currentCourses = [], ownStudentId = '', ownEmail = '' } = {}) {
  const lower = String(text ?? '').toLowerCase();
  const courses = findCourseRefs(text, catalog);
  const constraints = extractConstraints(text, currentCourses.length ? currentCourses : catalog);
  const targetGpa = parseTargetGpa(text);
  const horizon = parseHorizon(text);

  const intents = new Set();
  if (mentionsAnotherStudent(text, { ownStudentId, ownEmail })) intents.add('other_student');
  if (/\b(start over|reset|clear (?:my )?(?:caps|constraints|plan)|forget (?:the|my) (?:caps|plan))\b/.test(lower)) intents.add('reset');
  if (/unlock|lead(?:s)? to|open(?:s)? up|prerequisite (?:for|of)|what (?:comes|can i take) after|depend(?:s)? on|needed for/.test(lower)) {
    intents.add('unlocks');
  }
  if (/can i (?:take|register|enrol|do)|eligib|allowed to (?:take|register)|able to take|register for|enrol(?:l)? in|why can'?t i take|is .* locked/.test(lower)) {
    intents.add('eligibility');
  }
  if (targetGpa !== null || constraints.length > 0 || /plan (?:my )?gpa|gpa plan|improve my gpa|raise my gpa|lower my gpa|bring my gpa|target gpa/.test(lower)) {
    intents.add('plan_gpa');
  }
  if (/\b(looks good|sounds good|i'?m happy|that works|accept|deal|perfect|great,? thanks|ok(?:ay)?,? thanks|i'?ll take it)\b/.test(lower)) {
    intents.add('accept');
  }
  if (/schedule status|workflow|advising deadline|deadline|my draft|my schedule|blocking/.test(lower)) intents.add('schedule_status');
  if (/\b(roadmap|degree map|degree plan|critical path|earliest graduation|remaining curriculum|courses? (?:do i need to (?:take|complete)|(?:that are )?(?:left|remaining)|remain)|what do i need to graduate|how do i graduate)\b/.test(lower)) {
    intents.add('roadmap');
  }
  if (/academic history|my grades|completed courses|courses (?:i )?(?:have )?(?:completed|passed|left|remaining)|remaining courses|failed courses|what have i (?:passed|completed)|transcript/.test(lower)) {
    intents.add('history');
  }
  if (/my (?:current )?gpa|my standing|probation|which semester|what semester|completed hours|how many hours|credit (?:hour )?allowance|my profile|my major/.test(lower) && !intents.has('plan_gpa')) {
    intents.add('profile');
  }

  return {
    intents: [...intents],
    courses,
    constraints,
    targetGpa,
    numTerms: horizon.numTerms,
    byGraduation: horizon.byGraduation,
  };
}
