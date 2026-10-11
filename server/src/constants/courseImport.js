/**
 * CSV import contract (Req 128).
 * Faculty values follow the requirement example: CS, DMET, and MET
 * (MET = courses common to both majors). Stored canonically as listed.
 *
 * recommendedSemester may be blank for electives only; core and huma
 * require an integer 1–10.
 */
export const ALLOWED_FACULTIES = Object.freeze(['CS', 'DMET', 'MET']);
export const ALLOWED_COURSE_TYPES = Object.freeze(['core', 'elective', 'huma']);
export const ALLOWED_SEASONS = Object.freeze(['Winter', 'Spring', 'Summer']);

export const CREDIT_HOURS_MIN = 1;
export const CREDIT_HOURS_MAX = 12;

export const RECOMMENDED_SEMESTER_MIN = 1;
export const RECOMMENDED_SEMESTER_MAX = 10;

export const COURSE_NAME_MAX_LENGTH = 120;
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_DATA_ROWS = 1000;
export const MAX_RETURNED_ERRORS = 200;

export const COURSE_CODE_PATTERN = /^[A-Za-z]+ \d{3,4}$/;

export const REQUIRED_CSV_COLUMNS = Object.freeze([
  'courseCode',
  'name',
  'creditHours',
  'courseType',
  'faculty',
  'recommendedSemester',
  'offeringSeason',
  'prerequisites',
]);
