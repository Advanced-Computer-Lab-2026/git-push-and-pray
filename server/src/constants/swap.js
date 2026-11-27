// Requirements 35-39: whole-schedule swap requests between Normal Students.
export const SWAP_REQUEST_STATUS = Object.freeze({
  OPEN: 'Open',
  COMPLETED: 'Completed',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'Expired',
});

export const SWAP_REQUEST_STATUSES = Object.freeze(Object.values(SWAP_REQUEST_STATUS));

// Statuses that allow withdrawing the request (Req 39).
export const WITHDRAWABLE_SWAP_STATUSES = Object.freeze([SWAP_REQUEST_STATUS.OPEN]);
