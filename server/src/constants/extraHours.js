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
  CANCELLED: 'Cancelled', // Req 102: unpaid deferred charge cancelled for an eligible cancelled request
  REFUNDED: 'Refunded', // Req 102: paid charge refunded to wallet
});

// Settlement (Reqs 90-92, 102).
export const SETTLEMENT_OPTIONS = Object.freeze(['pay_now', 'next_installment']);
export const SETTLEMENT_STATUSES = Object.freeze({
  UNSETTLED: 'unsettled',
  PAID: 'paid',
  DEFERRED: 'deferred',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
});

// Req 83 schema constants
export const REQ83_COORDINATOR_DECISIONS = Object.freeze({
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
});

export const REQ83_SETTLEMENT_OPTIONS = Object.freeze({
  NONE: 'None',
  PAY_NOW: 'PayNow',
  INSTALLMENT: 'Installment',
});

export const REQ83_SETTLEMENT_STATUSES = Object.freeze({
  NOT_APPLICABLE: 'NotApplicable',
  AWAITING_PAYMENT_CHOICE: 'AwaitingPaymentChoice',
  PENDING_PAYMENT: 'PendingPayment',
  SETTLED: 'Settled',
  FAILED: 'Failed',
});

export const MAX_NON_GRADUATING_EXTRA_HOURS = 3;

export const pricePerHourFor = (isRepeated) => (isRepeated ? PRICE_PER_HOUR.REPEATED : PRICE_PER_HOUR.NEW);
