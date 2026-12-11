import mongoose from 'mongoose';
import { PASS_PERCENTAGE } from '../../utils/transcript.js';

/**
 * GUC German grade scale (lower is better).
 * Default scale matches standard GUC grading: 0.7 (A+) down to 4.0 (D) passing, 5.0 (F/FA) failing.
 * Probation threshold on the GUC scale is >= 3.70 (consistent with creditHours.js and probationWarningService.js).
 */
export const DEFAULT_GERMAN_GRADE_SCALE = Object.freeze([
  { point: 0.7, letter: 'A+', minPercentage: 94, passing: true },
  { point: 1.0, letter: 'A', minPercentage: 90, passing: true },
  { point: 1.3, letter: 'A-', minPercentage: 86, passing: true },
  { point: 1.7, letter: 'B+', minPercentage: 82, passing: true },
  { point: 2.0, letter: 'B', minPercentage: 78, passing: true },
  { point: 2.3, letter: 'B-', minPercentage: 74, passing: true },
  { point: 2.7, letter: 'C+', minPercentage: 70, passing: true },
  { point: 3.0, letter: 'C', minPercentage: 65, passing: true },
  { point: 3.3, letter: 'C-', minPercentage: 60, passing: true },
  { point: 3.7, letter: 'D+', minPercentage: 55, passing: true },
  { point: 4.0, letter: 'D', minPercentage: 50, passing: true },
  { point: 5.0, letter: 'F', minPercentage: 0, passing: false },
]);

export const PASSING_MAX_POINT = 4.0;
export const FAIL_POINT = 5.0;
export const PROBATION_MIN_GPA = 3.7;

/**
 * Repeated-course rule used across progress and GPA planning:
 * When a course is attempted multiple times (e.g. failed then retaken or makeup),
 * the latest attempt replaces prior attempts in GPA and earned-hours calculations.
 */
export const REPEATED_COURSE_RULE = Object.freeze({
  mode: 'latest_attempt_replaces',
  countCreditHoursOnce: true,
  description:
    'Retaking a course replaces the prior attempt in GPA calculations and counts earned credit hours once.',
});

const LETTER_ALIAS_TO_POINT = new Map([
  ['A+', 0.7],
  ['A', 1.0],
  ['A-', 1.3],
  ['B+', 1.7],
  ['B', 2.0],
  ['B-', 2.3],
  ['C+', 2.7],
  ['C', 3.0],
  ['C-', 3.3],
  ['D+', 3.7],
  ['D', 4.0],
  ['F', 5.0],
  ['FA', 5.0],
]);

/**
 * Loads the active German grade scale and repeated-course rule from environment config
 * or an optional `gradeconfigs` database collection, falling back to the default GUC scale.
 */
export async function loadGradeScaleConfig() {
  let scale = DEFAULT_GERMAN_GRADE_SCALE;
  let repeatedCourseRule = REPEATED_COURSE_RULE;
  let source = 'default';

  if (process.env.GRADE_SCALE_JSON) {
    try {
      const parsed = JSON.parse(process.env.GRADE_SCALE_JSON);
      if (Array.isArray(parsed) && parsed.length > 0) {
        scale = normalizeScale(parsed);
        source = 'env';
      }
    } catch {
      // Ignore malformed override and keep default scale.
    }
  } else if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    try {
      const doc = await mongoose.connection.db
        .collection('gradeconfigs')
        .findOne({ active: true });
      if (doc && Array.isArray(doc.scale) && doc.scale.length > 0) {
        scale = normalizeScale(doc.scale);
        source = 'database';
      }
      if (doc?.repeatedCourseRule?.mode) {
        repeatedCourseRule = Object.freeze({
          ...REPEATED_COURSE_RULE,
          ...doc.repeatedCourseRule,
        });
      }
    } catch {
      // Optional collection absent or unreadable; keep default scale.
    }
  }

  return {
    scale,
    points: getGradePoints(scale),
    passingMaxPoint: PASSING_MAX_POINT,
    failPoint: FAIL_POINT,
    probationMinGpa: PROBATION_MIN_GPA,
    repeatedCourseRule,
    source,
  };
}

function normalizeScale(entries) {
  return [...entries]
    .map((entry) => ({
      point: Number(entry.point),
      letter: String(entry.letter || '').trim().toUpperCase(),
      minPercentage: Number(entry.minPercentage ?? 0),
      passing: entry.passing !== undefined ? Boolean(entry.passing) : Number(entry.point) <= PASSING_MAX_POINT,
    }))
    .filter((entry) => Number.isFinite(entry.point))
    .sort((a, b) => a.point - b.point);
}

/** Returns sorted German grade points from best (0.7) to worst (5.0). */
export function getGradePoints(scale = DEFAULT_GERMAN_GRADE_SCALE) {
  return [...scale].map((item) => item.point).sort((a, b) => a - b);
}

export function isPassingPoint(point, maxPassing = PASSING_MAX_POINT) {
  const num = Number(point);
  return Number.isFinite(num) && num <= maxPassing;
}

/** Converts a letter grade (e.g. 'A+', 'B-', 'FA') to its German grade point, or null if unknown. */
export function letterToGradePoint(letter, scale = DEFAULT_GERMAN_GRADE_SCALE) {
  const normalized = String(letter ?? '').trim().toUpperCase();
  if (!normalized) return null;
  const fromScale = scale.find((entry) => entry.letter.toUpperCase() === normalized);
  if (fromScale) return fromScale.point;
  return LETTER_ALIAS_TO_POINT.get(normalized) ?? null;
}

/** Converts a percentage score (0–100 or '68%') to a German grade point using PASS_PERCENTAGE (50%). */
export function percentageToGradePoint(rawPercentage, scale = DEFAULT_GERMAN_GRADE_SCALE) {
  const cleaned = typeof rawPercentage === 'string' ? rawPercentage.replace('%', '').trim() : rawPercentage;
  const pct = Number(cleaned);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  if (pct < PASS_PERCENTAGE) return FAIL_POINT;

  const sorted = [...scale]
    .filter((entry) => entry.passing)
    .sort((a, b) => b.minPercentage - a.minPercentage);
  for (const entry of sorted) {
    if (pct >= entry.minPercentage) return entry.point;
  }
  return PASSING_MAX_POINT;
}

/** Converts a numeric grade point, letter grade, or percentage string into a German grade point. */
export function gradeToPoint(rawGrade, scale = DEFAULT_GERMAN_GRADE_SCALE) {
  if (rawGrade === null || rawGrade === undefined || rawGrade === '') return null;
  if (typeof rawGrade === 'number' && Number.isFinite(rawGrade)) {
    return snapToGradeScale(rawGrade, scale);
  }
  const text = String(rawGrade).trim();
  if (!text) return null;
  if (/%$/.test(text)) return percentageToGradePoint(text, scale);
  const numeric = Number(text);
  if (Number.isFinite(numeric)) return snapToGradeScale(numeric, scale);
  return letterToGradePoint(text, scale);
}

/**
 * Snaps an arbitrary numeric point to the discrete German grade scale.
 * - 'nearest': closest point on the scale (ties break toward better/lower grade).
 * - 'best_at_or_below': worst (highest) scale point <= target (still meets a <= budget).
 * - 'worst_at_or_above': best (lowest) scale point >= target (satisfies a cap/minimum difficulty).
 */
export function snapToGradeScale(
  targetPoint,
  scale = DEFAULT_GERMAN_GRADE_SCALE,
  { direction = 'nearest', passingOnly = false } = {},
) {
  const value = Number(targetPoint);
  if (!Number.isFinite(value)) return null;
  const candidates = (passingOnly ? scale.filter((entry) => entry.passing) : scale)
    .map((entry) => entry.point)
    .sort((a, b) => a - b);
  if (candidates.length === 0) return null;

  if (direction === 'best_at_or_below') {
    const valid = candidates.filter((p) => p <= value + 1e-9);
    return valid.length ? valid[valid.length - 1] : candidates[0];
  }
  if (direction === 'worst_at_or_above') {
    const valid = candidates.filter((p) => p >= value - 1e-9);
    return valid.length ? valid[0] : candidates[candidates.length - 1];
  }

  let best = candidates[0];
  let bestDiff = Math.abs(candidates[0] - value);
  for (const point of candidates.slice(1)) {
    const diff = Math.abs(point - value);
    if (diff < bestDiff - 1e-9) {
      best = point;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Applies the repeated-course rule to an ordered list of graded course attempts.
 * Each item: { courseKey, creditHours, gradePoint, passed? }.
 * Returns effective GPA courses, total GPA credit hours, and weighted GPA.
 */
export function applyRepeatedCourseRule(attempts = [], rule = REPEATED_COURSE_RULE) {
  const byCourse = new Map();

  for (const attempt of attempts) {
    const key = String(attempt.courseKey ?? attempt.courseId ?? attempt.code ?? '');
    if (!key) continue;
    const hours = Number(attempt.creditHours) || 0;
    const point = attempt.gradePoint != null ? Number(attempt.gradePoint) : gradeToPoint(attempt.grade);
    if (!Number.isFinite(point)) continue;

    const existing = byCourse.get(key);
    if (!existing) {
      byCourse.set(key, { ...attempt, courseKey: key, creditHours: hours, gradePoint: point });
      continue;
    }

    if (rule.mode === 'average_all_attempts') {
      const list = Array.isArray(existing) ? existing : [existing];
      list.push({ ...attempt, courseKey: key, creditHours: hours, gradePoint: point });
      byCourse.set(key, list);
    } else {
      // 'latest_attempt_replaces': later attempt replaces earlier attempt for the same course.
      byCourse.set(key, { ...attempt, courseKey: key, creditHours: hours, gradePoint: point });
    }
  }

  const effective = [...byCourse.values()].flat();
  const totalGpaHours = effective.reduce((sum, item) => sum + (Number(item.creditHours) || 0), 0);
  const weightedSum = effective.reduce(
    (sum, item) => sum + (Number(item.creditHours) || 0) * item.gradePoint,
    0,
  );
  const computedGpa = totalGpaHours > 0 ? Number((weightedSum / totalGpaHours).toFixed(4)) : null;

  return {
    rule,
    effectiveCourses: effective,
    totalGpaHours,
    computedGpa,
  };
}
