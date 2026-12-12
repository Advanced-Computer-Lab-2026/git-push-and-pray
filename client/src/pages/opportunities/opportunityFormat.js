// Paid work pays within this range; volunteering is unpaid.
export const PAY = { min: 2000, max: 3500 };

export const TYPES = [
  { value: 'paid', label: 'Paid work' },
  { value: 'volunteer', label: 'Volunteering (unpaid)' },
];
export const isVolunteer = (opportunity) => opportunity?.type === 'volunteer';

export const CATEGORIES = [
  { value: 'childcare', label: 'Childcare' },
  { value: 'tutoring', label: 'School tutoring' },
  { value: 'events', label: 'Events' },
  { value: 'campus', label: 'Campus services' },
  { value: 'other', label: 'Other' },
];
export const categoryLabel = (value) => CATEGORIES.find((category) => category.value === value)?.label || value;

// Dates are stored at 00:00 UTC, so they are also shown in UTC.
export const formatDate = (value) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatPeriod = ({ startDate, endDate }) => `${formatDate(startDate)} to ${formatDate(endDate)}`;
export const formatPay = (pay) => `${Number(pay).toLocaleString('en-GB')} EGP`;
/** "3,000 EGP" for paid work, "Unpaid (volunteer)" for volunteering. */
export const formatReward = (opportunity) => (isVolunteer(opportunity) ? 'Unpaid (volunteer)' : formatPay(opportunity.pay));

/** Badge for a sign-up: its stored status, or how far an active one has come. */
export function signupStatus({ status, opportunity }) {
  if (status === 'completed') return { label: 'Completed', variant: 'active' };
  if (status === 'opted-out') return { label: 'Opted out', variant: 'elective' };
  if (status === 'not-completed') return { label: 'Not completed', variant: 'elective' };
  if (opportunity.hasEnded) return { label: 'Waiting for confirmation', variant: 'upcoming' };
  if (opportunity.hasStarted) return { label: 'In progress', variant: 'upcoming' };
  return { label: 'Signed up', variant: 'core' };
}
