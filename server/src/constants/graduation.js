// Requirements 103-111: graduation plans and exit-exam requests.

// A plan lives as a private Draft (Req 106) until it is Submitted (Req 107).
// Accepted/Rejected are the Coordinator decisions from Req 113; Rejection
// returns the plan to Draft in that future flow, so they are declared here.
export const PLAN_STATUSES = Object.freeze(['Draft', 'Submitted', 'Accepted', 'Rejected']);
export const DRAFT = 'Draft';
export const SUBMITTED = 'Submitted';

// Req 103: courses may only be placed in the next Winter, Spring or Summer term.
export const PLAN_SEASONS = Object.freeze(['Winter', 'Spring', 'Summer']);
// A graduation plan covers at most three consecutive terms (one year).
export const MAX_PLAN_TERMS = 3;

// Req 108/109: the exit-exam request workflow mirrors mandatory-course removals.
export const EXIT_EXAM_STATUSES = Object.freeze(['Pending', 'Approved', 'Rejected']);

export const REASON_MAX_LENGTH = 1000;
export const RESPONSE_NOTE_MAX_LENGTH = 1000;

// Vocabulary already used by the advisor student directory filter (Req 52).
export const PENDING_TYPE_EXIT_EXAM = 'Exit Exam';
export const PENDING_TYPE_GRADUATION_PLAN = 'Graduation Plan';

// Assumption (documented for the reviewer): a course without stored offering
// seasons is assumed to run in the two main semesters only.
export const DEFAULT_OFFERING_SEASONS = Object.freeze(['Winter', 'Spring']);
