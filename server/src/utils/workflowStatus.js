import { ROLES } from '../constants/roles.js';

export const NORMAL_STUDENT_STATUSES = [
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
];

export const ADVISING_STUDENT_STATUSES = [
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
];

const normalStatusMap = {
  'schedule assigned': 'Schedule Assigned',
  'swap request open': 'Swap Request Open',
  'swap requested': 'Swap Request Open',
  'swap completed': 'Swap Completed',
  'swap withdrawn': 'Swap Withdrawn',
  'swap expired': 'Swap Expired',
  'scheduleassigned': 'Schedule Assigned',
};

const advisingStatusMap = {
  'not started': 'Not Started',
  'draft': 'Draft',
  'ready for student review': 'Ready for Student Review',
  'ready for review': 'Ready for Student Review',
  'change request pending': 'Change Request Pending',
  'pending approval': 'Pending Approval',
  'awaiting payment choice': 'Awaiting Payment Choice',
  'deferred to next installment': 'Deferred to Next Installment',
  'ready to process': 'Ready to Process',
  'processed': 'Processed',
  'reopened': 'Reopened',
};

export function getStudentType(student = {}) {
  const directType = student.studentType || student.user?.role || student.role;
  if (directType === ROLES.NORMAL_STUDENT || directType === 'normal-student' || directType === 'normal') {
    return ROLES.NORMAL_STUDENT;
  }
  if (directType === ROLES.ADVISING_STUDENT || directType === 'advising-student' || directType === 'advising') {
    return ROLES.ADVISING_STUDENT;
  }
  return student.user?.role === ROLES.ADVISING_STUDENT ? ROLES.ADVISING_STUDENT : ROLES.NORMAL_STUDENT;
}

export function calculateWorkflowStatus(student = {}) {
  const studentType = getStudentType(student);
  const rawStatus = student.workflowState || student.workflowStatus || student.swapStatus || student.advisingStatus || student.status || student.currentStatus;
  const normalized = String(rawStatus || '').trim().toLowerCase();

  if (studentType === ROLES.NORMAL_STUDENT) {
    if (!normalized) {
      return 'Schedule Assigned';
    }
    return normalStatusMap[normalized] || NORMAL_STUDENT_STATUSES[0];
  }

  if (studentType === ROLES.ADVISING_STUDENT) {
    if (!normalized) {
      return 'Not Started';
    }
    return advisingStatusMap[normalized] || ADVISING_STUDENT_STATUSES[0];
  }

  return NORMAL_STUDENT_STATUSES[0];
}

export function calculateBlockingStep(student = {}) {
  const status = calculateWorkflowStatus(student);
  const explicit = student.blockingStep || student.currentBlockingStep;
  const normalizedExplicit = String(explicit || '').trim();
  if (normalizedExplicit) {
    return normalizedExplicit;
  }

  switch (status) {
    case 'Swap Request Open':
      return 'Swap Request';
    case 'Swap Completed':
      return 'Swap Finalized';
    case 'Swap Withdrawn':
      return 'Swap Cancelled';
    case 'Swap Expired':
      return 'Swap Deadline';
    case 'Draft':
      return 'Schedule Draft';
    case 'Ready for Student Review':
      return 'Student Review';
    case 'Change Request Pending':
      return 'Advisor Review';
    case 'Pending Approval':
      return 'Approval';
    case 'Awaiting Payment Choice':
      return 'Payment Choice';
    case 'Deferred to Next Installment':
      return 'Installment Deferral';
    case 'Ready to Process':
      return 'Processing';
    case 'Reopened':
      return 'Reopen Review';
    default:
      return 'None';
  }
}
