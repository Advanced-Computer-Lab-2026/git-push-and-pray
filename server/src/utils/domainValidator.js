import { ROLES } from '../constants/roles.js';

// Regex patterns enforcing strict GUC institutional domain constraints
// Case-insensitive flag 'i' ensures valid match regardless of client casing
export const GUC_STUDENT_DOMAIN_REGEX = /^[a-zA-Z0-9._%+-]+@student\.guc\.edu\.eg$/i;
export const GUC_STAFF_DOMAIN_REGEX = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/i;

/**
 * Validates that an email conforms to either the GUC student or GUC staff email format.
 * @param {string} email - The email address to inspect.
 * @returns {boolean} True if the email is a recognized GUC institutional address.
 */
export function isValidGucEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  return GUC_STUDENT_DOMAIN_REGEX.test(trimmed) || GUC_STAFF_DOMAIN_REGEX.test(trimmed);
}

/**
 * Checks whether an email address conforms to the domain policy required for a specific user role.
 * 
 * Acceptance Criteria (Requirement 1):
 * - Staff/Admin emails (Advisor, Coordinator, Administrator) must end with @guc.edu.eg.
 * - Student emails (Normal Student, Advising Student) must end with @student.guc.edu.eg.
 * 
 * @param {string} email - The user's GUC email.
 * @param {string} role - The user's role from ROLES.
 * @returns {{ valid: boolean, error?: string }} Result object with validation status and diagnostic message.
 */
export function validateRoleDomain(email, role) {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email address is required.' };
  }

  const trimmed = email.trim().toLowerCase();

  const isStudentRole = role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT;
  const isStaffRole = role === ROLES.ADVISOR || role === ROLES.COORDINATOR || role === ROLES.ADMINISTRATOR;

  if (isStudentRole) {
    if (!GUC_STUDENT_DOMAIN_REGEX.test(trimmed)) {
      return {
        valid: false,
        error: 'Student accounts must use a valid GUC student email address (@student.guc.edu.eg).',
      };
    }
    return { valid: true };
  }

  if (isStaffRole) {
    if (!GUC_STAFF_DOMAIN_REGEX.test(trimmed)) {
      return {
        valid: false,
        error: 'Staff and Administrator accounts must use a valid GUC staff email address (@guc.edu.eg).',
      };
    }
    return { valid: true };
  }

  return { valid: false, error: 'Unrecognized user role domain policy.' };
}
