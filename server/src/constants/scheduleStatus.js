// Reqs 79-82: lifecycle of an advisor-built (draft) Schedule.
//   draft -> ready_for_student_review -> processed, and processed -> draft (reopen, reason required).
export const SCHEDULE_STATUS = Object.freeze({
  DRAFT: 'draft',
  READY: 'ready_for_student_review',
  PROCESSED: 'processed',
});

export const SCHEDULE_STATUSES = Object.freeze(Object.values(SCHEDULE_STATUS));

// Credit hours a student may take without an approval (Req 79). An approved higher limit
// (StudentProfile.approvedCreditHourLimit, set by the extra-hours approval flow) raises the maximum.
export const CREDIT_LIMITS = Object.freeze({ min: 12, max: 18 });

export const REOPEN_REASON_MAX_LENGTH = 500;
