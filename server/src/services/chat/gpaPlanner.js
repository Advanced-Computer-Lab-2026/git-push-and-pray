import {
  DEFAULT_GERMAN_GRADE_SCALE,
  PASSING_MAX_POINT,
  PROBATION_MIN_GPA,
  REPEATED_COURSE_RULE,
  gradeToPoint,
  snapToGradeScale,
} from '../academicProgress/gradeScale.js';

/**
 * Feature 2: deterministic GPA planner used by the "Ask the Advisor" chatbot.
 * The language model never does grade arithmetic: it only reports what this returns.
 *
 * German scale, lower is better. Definitions (one term):
 *   G = current GPA, H = completed (GPA) hours, h_i = credit hours of current course i, T = target.
 *   Budget B = T × (H + Σh_i) − G × H. The plan is feasible when Σ h_i × grade_i ≤ B.
 * With extra future terms (F hours at assumed average A): B = T × (H + Σh_i + F) − G × H − A × F.
 * A is never worse than the target: aiming better than the usual assumption means keeping
 * that target in later terms too. Otherwise each extra term would pull the GPA away from
 * the target, and a long horizon such as "by graduation" could never succeed.
 */

export const GPA_PLANNER_DEFAULTS = Object.freeze({
  assumedFutureTermAverage: 1.7,
  futureTermHours: 24,
  maxTerms: 8,
});

const EPSILON = 1e-9;
const round2 = (value) => Math.round(value * 100) / 100;
const codeKey = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();

function passingPoints(scale) {
  return scale
    .filter((entry) => entry.passing !== false && entry.point <= PASSING_MAX_POINT + EPSILON)
    .map((entry) => entry.point)
    .sort((a, b) => a - b);
}

function letterFor(point, scale) {
  return scale.find((entry) => Math.abs(entry.point - point) < EPSILON)?.letter ?? '';
}

/**
 * Repeated-course rule (single place): the latest attempt replaces the earlier one.
 * A course being retaken whose old grade is still counted in the stored GPA has that
 * old attempt removed from the base before planning. Other rules keep the base as is.
 */
export function applyRetakeRuleToBase({ currentGpa, completedHours, courses = [], rule = REPEATED_COURSE_RULE }) {
  let points = currentGpa * completedHours;
  let hours = completedHours;
  const removed = [];

  if (rule.mode === 'latest_attempt_replaces') {
    for (const course of courses) {
      const previous = Number(course.previousGradePoint);
      const courseHours = Number(course.creditHours) || 0;
      if (!course.previousAttemptCountedInGpa || !Number.isFinite(previous) || courseHours <= 0) continue;
      if (hours - courseHours < 0) continue;
      points -= previous * courseHours;
      hours -= courseHours;
      removed.push({ code: course.code, creditHours: courseHours, previousGradePoint: previous });
    }
  }

  return { basePoints: points, baseHours: hours, removed };
}

/**
 * Merges caps from a new message into the accumulated list. A newer cap on the same
 * course replaces the older one; caps on other courses are kept.
 */
export function mergeConstraints(existing = [], incoming = []) {
  const byCourse = new Map();
  for (const item of [...existing, ...incoming]) {
    if (!item?.courseCode) continue;
    byCourse.set(codeKey(item.courseCode), { courseCode: item.courseCode, bestPossibleGrade: item.bestPossibleGrade });
  }
  return [...byCourse.values()];
}

function normaliseCourses(courses, constraints, scale, warnings) {
  const points = passingPoints(scale);
  const best = points[0];
  const capsByCode = new Map();

  for (const constraint of constraints) {
    const point = gradeToPoint(constraint.bestPossibleGrade, scale);
    if (point === null) {
      warnings.push(`Ignored the cap "${constraint.bestPossibleGrade}" for ${constraint.courseCode}: it is not a grade on the scale.`);
      continue;
    }
    const known = courses.some((course) => codeKey(course.code) === codeKey(constraint.courseCode));
    if (!known) {
      warnings.push(`Ignored the cap for ${constraint.courseCode}: it is not one of your current courses.`);
      continue;
    }
    let cap = snapToGradeScale(point, scale, { direction: 'worst_at_or_above', passingOnly: true });
    if (point > PASSING_MAX_POINT + EPSILON) {
      warnings.push(`A cap worse than ${PASSING_MAX_POINT} in ${constraint.courseCode} would be a fail; the plan assumes a pass at ${PASSING_MAX_POINT}.`);
      cap = PASSING_MAX_POINT;
    }
    capsByCode.set(codeKey(constraint.courseCode), cap);
  }

  return courses.map((course) => {
    const cap = capsByCode.get(codeKey(course.code));
    return {
      code: course.code,
      name: course.name || course.code,
      creditHours: Math.max(0, Number(course.creditHours) || 0),
      cap: cap ?? best,
      capped: cap !== undefined,
    };
  });
}

function budgetFor({ target, basePoints, baseHours, currentHours, futureHours, futureAverage }) {
  return target * (baseHours + currentHours + futureHours) - basePoints - futureAverage * futureHours;
}

const weighted = (rows, key) => rows.reduce((sum, row) => sum + row.creditHours * row[key], 0);

/** Highest x such that Σ h_i × max(x, cap_i) ≤ budget, by bisection on [best, worst passing]. */
function waterFillLevel(rows, budget, best, worst) {
  const cost = (x) => rows.reduce((sum, row) => sum + row.creditHours * Math.max(x, row.cap), 0);
  if (cost(worst) <= budget + EPSILON) return worst;
  let low = best;
  let high = worst;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (cost(mid) <= budget + EPSILON) low = mid;
    else high = mid;
  }
  return low;
}

/**
 * Snaps the level to real grades (rounding toward the easier grade), then repairs the
 * rounding one grade step at a time, improving the highest-credit course among those with
 * the currently worst target, until the budget holds again.
 */
function allocateGrades(rows, budget, scale) {
  const points = passingPoints(scale);
  const best = points[0];
  const worst = points[points.length - 1];
  const level = waterFillLevel(rows, budget, best, worst);

  const allocated = rows.map((row) => {
    const raw = Math.max(level, row.cap);
    const snapped = snapToGradeScale(raw, scale, { direction: 'worst_at_or_above', passingOnly: true });
    return { ...row, targetGrade: Math.max(snapped, row.cap) };
  });

  let repairSteps = 0;
  while (weighted(allocated, 'targetGrade') > budget + EPSILON) {
    const improvable = allocated
      .filter((row) => row.creditHours > 0 && row.targetGrade - row.cap > EPSILON)
      // Worst grade first keeps the effort spread out; among equal grades the highest-credit course goes first.
      .sort((a, b) => b.targetGrade - a.targetGrade || b.creditHours - a.creditHours || a.code.localeCompare(b.code));
    if (improvable.length === 0) break;
    const row = improvable[0];
    const index = points.findIndex((point) => Math.abs(point - row.targetGrade) < EPSILON);
    row.targetGrade = index > 0 ? points[index - 1] : row.cap;
    repairSteps += 1;
  }

  return { allocated, level, repairSteps };
}

function bestCaseFeasible(rows, budget) {
  return weighted(rows, 'cap') <= budget + EPSILON;
}

/**
 * Plans the per-course grades needed to reach a target GPA.
 *
 * @param {object} input
 * @param {number} input.currentGpa
 * @param {number} input.completedHours - hours already counted in the GPA
 * @param {Array<{code, name?, creditHours, previousGradePoint?, previousAttemptCountedInGpa?}>} input.courses - this term's courses
 * @param {number} input.targetGpa
 * @param {number} [input.numTerms=1] - reach the target after this many terms
 * @param {Array<{courseCode, bestPossibleGrade}>} [input.constraints] - caps: best grade the student can reach
 * @param {number} [input.assumedFutureTermAverage=1.7]
 * @param {number} [input.futureTermHours=24] - credit hours per future term
 * @param {number} [input.maxTerms=8]
 * @param {Array} [input.scale] - German grade scale
 */
export function planGpa(input) {
  const {
    currentGpa,
    completedHours,
    courses = [],
    targetGpa,
    numTerms = 1,
    constraints = [],
    assumedFutureTermAverage = GPA_PLANNER_DEFAULTS.assumedFutureTermAverage,
    futureTermHours = GPA_PLANNER_DEFAULTS.futureTermHours,
    maxTerms = GPA_PLANNER_DEFAULTS.maxTerms,
    scale = DEFAULT_GERMAN_GRADE_SCALE,
    repeatedCourseRule = REPEATED_COURSE_RULE,
  } = input || {};

  const target = Number(targetGpa);
  const gpa = Number(currentGpa);
  const hours = Number(completedHours);
  const points = passingPoints(scale);
  const bestPoint = points[0];
  const worstPassing = points[points.length - 1];

  if (!Number.isFinite(target) || target < bestPoint || target > 5) {
    throw new RangeError(`Target GPA must be a number between ${bestPoint} and 5.0.`);
  }
  if (!Number.isFinite(gpa) || gpa < bestPoint || gpa > 5) {
    throw new RangeError('Current GPA is missing or outside the grade scale.');
  }
  if (!Number.isFinite(hours) || hours < 0) throw new RangeError('Completed hours must be zero or more.');
  const requestedTerms = Math.max(1, Math.floor(Number(numTerms) || 1));
  const limit = Math.max(requestedTerms, Math.floor(Number(maxTerms) || GPA_PLANNER_DEFAULTS.maxTerms));
  const defaultFutureAverage = Number(assumedFutureTermAverage);
  const futureAverage = Math.min(defaultFutureAverage, target);
  const perTermHours = Math.max(0, Number(futureTermHours) || 0);

  const warnings = [];
  const rows = normaliseCourses(courses, constraints, scale, warnings);
  const { basePoints, baseHours, removed } = applyRetakeRuleToBase({
    currentGpa: gpa,
    completedHours: hours,
    courses,
    rule: repeatedCourseRule,
  });
  const currentHours = rows.reduce((sum, row) => sum + row.creditHours, 0);

  const assumptions = [
    'Projections are estimates, not guarantees.',
    'German grade scale: 0.7 is the best grade and 4.0 the lowest pass; lower GPA is better.',
    `GPA is credit-hour weighted over ${hours} completed hours plus this term's ${currentHours} hours.`,
    `Repeated courses: ${repeatedCourseRule.description}`,
  ];
  if (rows.some((row) => row.creditHours === 0)) {
    warnings.push('Courses with 0 credit hours do not affect the GPA.');
  }
  if (gpa >= PROBATION_MIN_GPA - EPSILON) {
    warnings.push(`You are currently at probation level (GPA ${PROBATION_MIN_GPA} or worse); credit-hour limits are reduced.`);
  }

  const budgetForTerms = (termCount) => {
    const futureHours = (termCount - 1) * perTermHours;
    return {
      futureHours,
      budget: budgetFor({ target, basePoints, baseHours, currentHours, futureHours, futureAverage }),
    };
  };

  const oneTermHours = baseHours + currentHours;
  const base = {
    bestCaseThisTermGpa: round2(oneTermHours > 0 ? (basePoints + weighted(rows, 'cap')) / oneTermHours : gpa),
    targetGpa: target,
    currentGpa: gpa,
    completedHours: hours,
    currentTermHours: currentHours,
    numTermsRequested: requestedTerms,
    constraints: rows.filter((row) => row.capped).map((row) => ({ courseCode: row.code, cap: row.cap, letter: letterFor(row.cap, scale) })),
    retakeAdjustments: removed,
    assumedFutureTermAverage: futureAverage,
    futureTermHours: perTermHours,
    assumptions,
    warnings,
  };

  const finish = (status, termCount, { budget, futureHours }) => {
    const { allocated, repairSteps } = allocateGrades(rows, budget, scale);
    const plannedPoints = weighted(allocated, 'targetGrade');
    const totalHours = baseHours + currentHours + futureHours;
    const projected = totalHours > 0
      ? (basePoints + plannedPoints + futureAverage * futureHours) / totalHours
      : gpa;
    if (projected >= PROBATION_MIN_GPA - EPSILON) {
      warnings.push(`The projected GPA is still at probation level (${PROBATION_MIN_GPA} or worse).`);
    }
    if (termCount > 1) {
      assumptions.push(
        `Each of the ${termCount - 1} later term(s) assumes ${perTermHours} credit hours at an average of ${futureAverage}.`,
      );
      if (futureAverage < defaultFutureAverage - EPSILON) {
        assumptions.push(
          `Your target is better than the usual ${defaultFutureAverage} assumption, so you would need to keep averaging ${futureAverage} or better in every later term.`,
        );
      }
    }
    return {
      ...base,
      status,
      termsUsed: termCount,
      minTermsNeeded: termCount,
      rows: allocated.map((row) => ({
        code: row.code,
        name: row.name,
        creditHours: row.creditHours,
        targetGrade: row.creditHours > 0 ? row.targetGrade : null,
        letter: row.creditHours > 0 ? letterFor(row.targetGrade, scale) : '',
        cap: row.capped ? row.cap : null,
        locked: row.capped && Math.abs(row.targetGrade - row.cap) < EPSILON,
      })),
      budget: round2(budget),
      plannedGradePoints: round2(plannedPoints),
      slack: round2(budget - plannedPoints),
      projectedGpa: round2(projected),
      repairSteps,
      bindingConstraints: [],
    };
  };

  // Target already met or better: every course only needs a pass.
  const requested = budgetForTerms(requestedTerms);
  if (currentHours > 0 && weighted(rows.map((row) => ({ ...row, cap: Math.max(row.cap, worstPassing) })), 'cap') <= requested.budget + EPSILON) {
    return finish('already_on_track', requestedTerms, requested);
  }

  if (currentHours === 0 && requestedTerms === 1) {
    const met = gpa <= target + EPSILON;
    return {
      ...base,
      status: met ? 'already_on_track' : 'no_current_courses',
      termsUsed: 1,
      minTermsNeeded: met ? 1 : null,
      rows: rows.map((row) => ({ code: row.code, name: row.name, creditHours: 0, targetGrade: null, letter: '', cap: null, locked: false })),
      budget: round2(requested.budget),
      plannedGradePoints: 0,
      slack: round2(requested.budget),
      projectedGpa: round2(gpa),
      repairSteps: 0,
      bindingConstraints: [],
    };
  }

  if (bestCaseFeasible(rows, requested.budget)) {
    return finish('feasible', requestedTerms, requested);
  }

  for (let termCount = requestedTerms + 1; termCount <= limit; termCount += 1) {
    const attempt = budgetForTerms(termCount);
    if (bestCaseFeasible(rows, attempt.budget)) return finish('needs_more_terms', termCount, attempt);
  }

  // Not reachable: name the caps that, if relaxed, would make the requested horizon work.
  const bindingConstraints = rows
    .filter((row) => row.capped)
    .filter((row) => bestCaseFeasible(rows.map((other) => (other === row ? { ...other, cap: bestPoint } : other)), requested.budget))
    .map((row) => ({ courseCode: row.code, cap: row.cap, letter: letterFor(row.cap, scale) }));
  const bestCaseHours = baseHours + currentHours;
  const bestCasePoints = basePoints + weighted(rows, 'cap');

  // Over a longer horizon, the later-term average that still reaches the target after the
  // best grades this term (rounded down, since lower is better). Null if even 0.7 is not enough.
  const laterHours = (requestedTerms - 1) * perTermHours;
  let requiredLaterAverage = null;
  if (laterHours > 0) {
    const needed = (target * (bestCaseHours + laterHours) - bestCasePoints) / laterHours;
    if (needed >= bestPoint - EPSILON) requiredLaterAverage = Math.floor(needed * 100 + EPSILON) / 100;
  }

  return {
    ...base,
    status: 'infeasible',
    termsUsed: requestedTerms,
    minTermsNeeded: null,
    maxTermsChecked: limit,
    rows: rows.map((row) => ({
      code: row.code,
      name: row.name,
      creditHours: row.creditHours,
      targetGrade: row.creditHours > 0 ? row.cap : null,
      letter: row.creditHours > 0 ? letterFor(row.cap, scale) : '',
      cap: row.capped ? row.cap : null,
      locked: row.capped,
    })),
    budget: round2(requested.budget),
    plannedGradePoints: round2(weighted(rows, 'cap')),
    slack: round2(requested.budget - weighted(rows, 'cap')),
    projectedGpa: round2(bestCaseHours > 0 ? bestCasePoints / bestCaseHours : gpa),
    bestCaseGpa: round2(bestCaseHours > 0 ? bestCasePoints / bestCaseHours : gpa),
    requiredLaterAverage,
    repairSteps: 0,
    bindingConstraints,
  };
}
