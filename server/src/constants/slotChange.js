// Requirements 40-43: advising-student slot-change requests on a schedule that is
// Ready for Student Review (before it is processed).
export const SLOT_CHANGE_STATUS = Object.freeze({
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
});

export const SLOT_CHANGE_STATUSES = Object.freeze(Object.values(SLOT_CHANGE_STATUS));

// The Advisor/Coordinator response fields are written by the decision feature (Req 48);
// Reqs 40-43 store and display them.
export const SLOT_CHANGE_NOTE_MAX_LENGTH = 500;

// Entry kept in StudentProfile.pendingRequestTypes while a slot-change request is pending
// (also read by Req 81's pre-processing checks).
export const PENDING_REQUEST_TYPE = 'Slot Change';
