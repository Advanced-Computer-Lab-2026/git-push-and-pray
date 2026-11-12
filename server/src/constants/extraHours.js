// Extra-hours requests (Reqs 83-92). Req 88: the Advising Student views Coordinator-approved requests.

// Req 83 pricing: repeated-course hours cost EGP 1,000 each; new-course hours cost EGP 800 each.
export const PRICE_PER_HOUR = Object.freeze({ REPEATED: 1000, NEW: 800 });
export const EXTRA_HOURS_CURRENCY = 'EGP';
export const MAX_TOTAL_HOURS = 34;

// Coordinator decision (Req 87).
export const COORDINATOR_DECISIONS = Object.freeze({ PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' });

// Request lifecycle. Statuses that start with "Pending"/"Awaiting" block schedule processing (Req 81).
export const EXTRA_HOURS_STATUSES = Object.freeze({
  PENDING_APPROVAL: 'Pending Approval',
  WITHDRAWN: 'Withdrawn', // Req 96: withdrawn by Advisor before Coordinator approval
  REJECTED: 'Rejected',
  AWAITING_PAYMENT_CHOICE: 'Awaiting Payment Choice', // approved, student has not chosen how to settle (Req 90)
  PAID: 'Paid', // Req 91
  DEFERRED: 'Deferred to Next Installment', // Req 92
  REFUNDED: 'Refunded',
});

// Settlement (Reqs 90-92).
export const SETTLEMENT_OPTIONS = Object.freeze(['pay_now', 'next_installment']);
export const SETTLEMENT_STATUSES = Object.freeze({
  UNSETTLED: 'unsettled',
  PAID: 'paid',
  DEFERRED: 'deferred',
  REFUNDED: 'refunded',
});

export const pricePerHourFor = (isRepeated) => (isRepeated ? PRICE_PER_HOUR.REPEATED : PRICE_PER_HOUR.NEW);
