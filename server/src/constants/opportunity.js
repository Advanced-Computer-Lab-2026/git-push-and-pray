// Allowed pay for one opportunity, in EGP.
export const OPPORTUNITY_PAY = Object.freeze({ min: 2000, max: 3500 });

export const OPPORTUNITY_CATEGORIES = ['childcare', 'tutoring', 'events', 'campus', 'other'];
export const OPPORTUNITY_STATUSES = ['open', 'closed'];

export const SIGNUP_STATUS = Object.freeze({
  ACTIVE: 'active',
  OPTED_OUT: 'opted-out',
  COMPLETED: 'completed',
  NOT_COMPLETED: 'not-completed',
});

// An opportunity at least this long is described as a whole semester.
export const SEMESTER_MIN_WEEKS = 12;
