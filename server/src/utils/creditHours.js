import { MAX_TOTAL_HOURS } from '../constants/extraHours.js';

/**
 * Standard credit-hour allowances per semester (Req 83):
 * - Semesters 3–4 (and <= 4): 34 hours
 * - Semesters 5–6: 30 hours
 * - Semester 7: 28 hours
 * - Semester 8 onward: 24 hours
 */
export function getStandardAllowanceForSemester(currentSemester) {
  const semester = Number(currentSemester);
  if (!Number.isFinite(semester) || semester <= 4) return 34;
  if (semester <= 6) return 30;
  if (semester === 7) return 28;
  return 24;
}

/**
 * Determines whether an advising student is on academic probation.
 * Rule: Probation students (GPA >= 3.70 on the GUC scale, or academicStanding === 'Probation').
 */
export function isProbationStudent(profile) {
  if (!profile) return false;
  const standing = String(profile.academicStanding || '').trim().toLowerCase();
  if (standing.includes('probation')) return true;
  const gpa = profile.gpa;
  if (gpa !== null && gpa !== undefined && gpa !== '') {
    const numericGpa = Number(gpa);
    if (Number.isFinite(numericGpa) && numericGpa >= 3.70) return true;
  }
  return false;
}

/**
 * Calculates extra-hours limits and eligibility for an advising student (Req 83).
 *
 * Rules:
 * 1. Probation students cannot receive extra hours under any circumstance.
 * 2. 34-hour hard cap: standardAllowance + requestedExtraHours <= 34.
 * 3. Student NOT graduating within one year: at most 3 extra hours above standard allowance.
 * 4. Student graduating within one year: extra hours up to the 34-hour total maximum.
 */
export function calculateExtraHoursLimits(profile, { isGraduatingWithinOneYear = null } = {}) {
  const standardAllowance = getStandardAllowanceForSemester(profile?.currentSemester);
  const onProbation = isProbationStudent(profile);

  const graduating =
    isGraduatingWithinOneYear !== null
      ? Boolean(isGraduatingWithinOneYear)
      : Boolean(profile?.graduatingWithinYear || Number(profile?.currentSemester) >= 8);

  if (onProbation) {
    return {
      standardAllowance,
      isGraduatingWithinOneYear: graduating,
      isProbation: true,
      maxAllowedExtraHours: 0,
      maxTotalHours: standardAllowance,
      canRequestExtraHours: false,
      blockReason:
        'Probation students (academic standing Probation or GPA >= 3.70) cannot receive extra credit hours under any circumstance.',
    };
  }

  // Hard cap is 34 total hours
  const headroomToCap = Math.max(0, MAX_TOTAL_HOURS - standardAllowance);

  let maxAllowedExtraHours;
  if (graduating) {
    maxAllowedExtraHours = headroomToCap;
  } else {
    maxAllowedExtraHours = Math.min(3, headroomToCap);
  }

  const canRequestExtraHours = maxAllowedExtraHours > 0;
  let blockReason = null;
  if (!canRequestExtraHours) {
    blockReason = `Student already has a standard allowance of ${standardAllowance} credit hours which reaches the ${MAX_TOTAL_HOURS}-hour university maximum.`;
  }

  return {
    standardAllowance,
    isGraduatingWithinOneYear: graduating,
    isProbation: false,
    maxAllowedExtraHours,
    maxTotalHours: standardAllowance + maxAllowedExtraHours,
    canRequestExtraHours,
    blockReason,
  };
}

