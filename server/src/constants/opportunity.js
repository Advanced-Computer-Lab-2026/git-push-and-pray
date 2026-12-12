// Allowed pay for one paid opportunity, in EGP. Volunteer opportunities are unpaid (pay 0).
export const OPPORTUNITY_PAY = Object.freeze({ min: 2000, max: 3500 });

// 'paid' is campus work with a salary; 'volunteer' is unpaid volunteering. Older records without a type are paid.
export const OPPORTUNITY_TYPES = ['paid', 'volunteer'];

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
