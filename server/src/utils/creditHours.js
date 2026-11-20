export const MAX_TOTAL_HOURS = 34;

/**
 * Standard credit-hour allowances per semester:
 * - Semesters 1–4 (specified for 3–4, lower semesters share 34): 34 hours
 * - Semesters 5–6: 30 hours
 * - Semester 7: 28 hours
 * - Semester 8+: 24 hours
 *
 * Probation students with GPA >= 3.70 receive 25% less hours, rounded up (Req 63).
 * Probation students cannot receive extra credit hours (Req 83).
 */
export function getStandardAllowanceForSemester(currentSemester) {
  const semester = Number(currentSemester);
  if (!Number.isFinite(semester) || semester <= 4) return 34;
  if (semester <= 6) return 30;
  if (semester === 7) return 28;
  return 24;
}

/**
 * Determines whether an advising student is on academic probation (Req 83).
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
 * GPA is authoritative when available. Older profiles without a GPA use their stored standing.
 */
export function isProbationReducedStudent(profile) {
  if (!profile) return false;
  const gpa = profile.gpa;
  if (gpa === null || gpa === undefined || gpa === '') return isProbationStudent(profile);
  const numericGpa = Number(gpa);
  return Number.isFinite(numericGpa) && numericGpa >= 3.7;
}

export function calculateCreditAllowance(profile, { approvedExtraHours = 0 } = {}) {
  const baseAllowance = getStandardAllowanceForSemester(profile?.currentSemester);
  const probationReduced = isProbationReducedStudent(profile);
  const standardAllowance = probationReduced ? Math.ceil(baseAllowance * 0.75) : baseAllowance;
  const extraHours = probationReduced
    ? 0
    : Math.min(
        MAX_TOTAL_HOURS - standardAllowance,
        Math.max(0, Number(approvedExtraHours) || 0),
      );
  const maxAllowedHours = standardAllowance + extraHours;

  return {
    semester: Number(profile?.currentSemester) || null,
    gpa: profile?.gpa ?? null,
    academicStanding: profile?.academicStanding || 'Good Standing',
    isProbationReduced: probationReduced,
    baseAllowance,
    standardAllowance,
    approvedExtraHours: extraHours,
    maxAllowedHours,
  };
}
