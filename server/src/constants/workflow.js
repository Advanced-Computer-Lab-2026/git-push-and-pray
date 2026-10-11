// Requirement 6: scheduling workflow statuses and the actions that produce them.

export const NORMAL_STUDENT_STATUSES = Object.freeze([
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
]);

export const ADVISING_STUDENT_STATUSES = Object.freeze([
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
]);

const ANY = '*';
const NO_SCHEDULE = null;

/**
 * Every workflow action: which student type performs it, the status it leads to,
 * and the statuses it may follow ('*' = any status of that student type).
 */
export const WORKFLOW_ACTIONS = Object.freeze({
  // Normal students (standard schedules and whole-schedule swaps)
  schedule_assigned: { studentType: 'normal', status: 'Schedule Assigned', from: [ANY] },
  swap_requested: {
    studentType: 'normal',
    status: 'Swap Request Open',
    from: ['Schedule Assigned', 'Swap Withdrawn', 'Swap Expired', 'Swap Completed'],
  },
  swap_completed: { studentType: 'normal', status: 'Swap Completed', from: ['Swap Request Open'] },
  swap_withdrawn: { studentType: 'normal', status: 'Swap Withdrawn', from: ['Swap Request Open'] },
  swap_expired: { studentType: 'normal', status: 'Swap Expired', from: ['Swap Request Open'] },

  // Advising students (advisor-built schedules)
  draft_started: { studentType: 'advising', status: 'Draft', from: ['Not Started'] },
  draft_ready_for_review: {
    studentType: 'advising',
    status: 'Ready for Student Review',
    from: ['Draft', 'Change Request Pending', 'Reopened'],
  },
  change_requested: {
    studentType: 'advising',
    status: 'Change Request Pending',
    from: ['Ready for Student Review'],
  },
  submitted_for_approval: {
    studentType: 'advising',
    status: 'Pending Approval',
    from: ['Ready for Student Review'],
  },
  approved_awaiting_payment: {
    studentType: 'advising',
    status: 'Awaiting Payment Choice',
    from: ['Pending Approval'],
  },
  payment_deferred: {
    studentType: 'advising',
    status: 'Deferred to Next Installment',
    from: ['Awaiting Payment Choice'],
  },
  ready_to_process: {
    studentType: 'advising',
    status: 'Ready to Process',
    from: ['Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment'],
  },
  processed: { studentType: 'advising', status: 'Processed', from: ['Ready to Process'] },
  reopened: { studentType: 'advising', status: 'Reopened', from: ['Processed'] },
});

// The step that currently blocks the workflow; null when nothing is pending.
export const BLOCKING_STEPS = Object.freeze({
  normal: {
    [NO_SCHEDULE]: 'Coordinator to assign a standard schedule group',
    'Schedule Assigned': null,
    'Swap Request Open': 'Waiting for a matching whole-schedule swap',
    'Swap Completed': null,
    'Swap Withdrawn': null,
    'Swap Expired': null,
  },
  advising: {
    'Not Started': 'Advisor to start the draft schedule',
    Draft: 'Advisor to complete the draft schedule',
    'Ready for Student Review': 'Student to review the draft schedule',
    'Change Request Pending': 'Advisor to answer the change request',
    'Pending Approval': 'Coordinator approval',
    'Awaiting Payment Choice': 'Student to choose a payment option',
    'Deferred to Next Installment': 'Payment with the next installment',
    'Ready to Process': 'Coordinator to process the schedule',
    Processed: null,
    Reopened: 'Advisor to update the reopened schedule',
  },
});

// Action sequences that lead to each status; used once to rebuild the action history of
// statuses stored before Requirement 6 calculated them.
export const ACTIONS_TO_REACH = Object.freeze({
  normal: {
    'Schedule Assigned': ['schedule_assigned'],
    'Swap Request Open': ['schedule_assigned', 'swap_requested'],
    'Swap Completed': ['schedule_assigned', 'swap_requested', 'swap_completed'],
    'Swap Withdrawn': ['schedule_assigned', 'swap_requested', 'swap_withdrawn'],
    'Swap Expired': ['schedule_assigned', 'swap_requested', 'swap_expired'],
  },
  advising: {
    'Not Started': [],
    Draft: ['draft_started'],
    'Ready for Student Review': ['draft_started', 'draft_ready_for_review'],
    'Change Request Pending': ['draft_started', 'draft_ready_for_review', 'change_requested'],
    'Pending Approval': ['draft_started', 'draft_ready_for_review', 'submitted_for_approval'],
    'Awaiting Payment Choice': [
      'draft_started', 'draft_ready_for_review', 'submitted_for_approval', 'approved_awaiting_payment',
    ],
    'Deferred to Next Installment': [
      'draft_started', 'draft_ready_for_review', 'submitted_for_approval', 'approved_awaiting_payment',
      'payment_deferred',
    ],
    'Ready to Process': ['draft_started', 'draft_ready_for_review', 'submitted_for_approval', 'ready_to_process'],
    Processed: ['draft_started', 'draft_ready_for_review', 'submitted_for_approval', 'ready_to_process', 'processed'],
    Reopened: [
      'draft_started', 'draft_ready_for_review', 'submitted_for_approval', 'ready_to_process', 'processed',
      'reopened',
    ],
  },
});
