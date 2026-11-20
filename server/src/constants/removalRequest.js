// Req 64: an Advisor asks for a mandatory course to be removed from a student's mandatory list.
export const REMOVAL_CATEGORIES = Object.freeze({
  MAKEUP: 'makeup_eligibility', // (a) incorrect designation: first- or second-makeup eligibility
  DEFERRAL: 'deferral', // (b) completed >157 hours, or restricted CS/Math/Physics pair in the same term
});
export const MAKEUP_TYPES = Object.freeze(['first-makeup', 'second-makeup']);
export const REMOVAL_STATUSES = Object.freeze(['Pending', 'Approved', 'Rejected']);

export const REASON_MAX_LENGTH = 1000;
export const RESPONSE_NOTE_MAX_LENGTH = 1000;

// Deferral rule (b). ASSUMPTION (no rule is defined elsewhere in the project): the hours threshold is strictly
// greater than 157, and a course may not be taken in the same term as a course of a different subject of this list.
export const DEFERRAL_HOURS_THRESHOLD = 157;
export const RESTRICTED_SUBJECT_PAIRS = Object.freeze([
  ['cs', 'math'],
  ['cs', 'physics'],
  ['math', 'physics'],
]);

// Course code prefix -> subject (PHYSt / PHYSp lab codes count as physics).
export const subjectOfCode = (code) => {
  const prefix = (/^[A-Za-z]+/.exec(String(code ?? '').trim()) || [''])[0].toUpperCase();
  if (prefix === 'CSEN') return 'cs';
  if (prefix === 'MATH') return 'math';
  if (prefix.startsWith('PHYS')) return 'physics';
  return null;
};
