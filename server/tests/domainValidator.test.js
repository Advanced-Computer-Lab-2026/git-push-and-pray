import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidGucEmail, validateRoleDomain } from '../src/utils/domainValidator.js';
import { ROLES } from '../src/constants/roles.js';

test('Domain Validator - detects valid GUC student email format', () => {
  assert.equal(isValidGucEmail('student.one@student.guc.edu.eg'), true);
  assert.equal(isValidGucEmail('karim.123@student.guc.edu.eg'), true);
});

test('Domain Validator - detects valid GUC staff/admin email format', () => {
  assert.equal(isValidGucEmail('advisor.test@guc.edu.eg'), true);
  assert.equal(isValidGucEmail('admin@guc.edu.eg'), true);
});

test('Domain Validator - rejects non-GUC domain emails', () => {
  assert.equal(isValidGucEmail('student@gmail.com'), false);
  assert.equal(isValidGucEmail('user@yahoo.com'), false);
  assert.equal(isValidGucEmail('user@guc.com'), false);
  assert.equal(isValidGucEmail(''), false);
});

test('Domain Validator - enforces student role domain consistency', () => {
  const validStudent = validateRoleDomain('student@student.guc.edu.eg', ROLES.NORMAL_STUDENT);
  assert.equal(validStudent.valid, true);

  const invalidDomainForStudent = validateRoleDomain('student@guc.edu.eg', ROLES.NORMAL_STUDENT);
  assert.equal(invalidDomainForStudent.valid, false);

  const externalForStudent = validateRoleDomain('student@gmail.com', ROLES.ADVISING_STUDENT);
  assert.equal(externalForStudent.valid, false);
});

test('Domain Validator - enforces staff/admin role domain consistency', () => {
  const validStaff = validateRoleDomain('advisor@guc.edu.eg', ROLES.ADVISOR);
  assert.equal(validStaff.valid, true);

  const studentDomainForStaff = validateRoleDomain('advisor@student.guc.edu.eg', ROLES.ADVISOR);
  assert.equal(studentDomainForStaff.valid, false);

  const validAdmin = validateRoleDomain('admin@guc.edu.eg', ROLES.ADMINISTRATOR);
  assert.equal(validAdmin.valid, true);
});
