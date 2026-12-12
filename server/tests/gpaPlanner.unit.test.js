import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRetakeRuleToBase,
  mergeConstraints,
  planGpa,
} from '../src/services/chat/gpaPlanner.js';

// Demo student: GPA 2.9 over 100 hours, five current courses (24 hours).
const demoCourses = [
  { code: 'CSEN 1003', name: 'Compilers', creditHours: 6 },
  { code: 'CSEN 601', name: 'Computer Networks', creditHours: 4 },
  { code: 'CSEN 603', name: 'Software Engineering', creditHours: 6 },
  { code: 'CSEN 604', name: 'Databases II', creditHours: 4 },
  { code: 'CSEN 605', name: 'Distributed Systems', creditHours: 4 },
];
const demo = { currentGpa: 2.9, completedHours: 100, courses: demoCourses };
const points = (plan) => plan.rows.reduce((sum, row) => sum + row.creditHours * (row.targetGrade ?? 0), 0);
const rowOf = (plan, code) => plan.rows.find((row) => row.code === code);

test('feasible in one term: budget formula, grades on the scale, budget holds', () => {
  const plan = planGpa({ ...demo, targetGpa: 2.7 });
  assert.equal(plan.status, 'feasible');
  assert.equal(plan.termsUsed, 1);
  // B = 2.7 × 124 − 2.9 × 100 = 44.8
  assert.equal(plan.budget, 44.8);
  const scale = [0.7, 1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0];
  for (const row of plan.rows) assert.ok(scale.includes(row.targetGrade), `${row.code} got ${row.targetGrade}`);
  assert.ok(points(plan) <= 44.8 + 1e-9);
  assert.ok(plan.slack >= 0);
  assert.ok(plan.projectedGpa <= 2.7);
});

test('infeasible in one term, feasible over multiple terms (minimum terms found)', () => {
  const plan = planGpa({ ...demo, targetGpa: 2.4 });
  // One term: B = 2.4 × 124 − 290 = 7.6 < best case 24 × 0.7 = 16.8.
  // Two terms (24h at 1.7): B = 2.4 × 148 − 290 − 40.8 = 24.4 ≥ 16.8.
  assert.equal(plan.status, 'needs_more_terms');
  assert.equal(plan.minTermsNeeded, 2);
  assert.equal(plan.budget, 24.4);
  assert.ok(points(plan) <= 24.4 + 1e-9);
  assert.ok(plan.projectedGpa <= 2.4);
});

test('caps are respected and push the other courses to improve', () => {
  const free = planGpa({ ...demo, targetGpa: 2.7 });
  const capped = planGpa({
    ...demo,
    targetGpa: 2.7,
    constraints: [{ courseCode: 'CSEN 1003', bestPossibleGrade: 'C' }],
  });
  assert.equal(capped.status, 'feasible');
  const compilers = rowOf(capped, 'CSEN 1003');
  assert.equal(compilers.cap, 3.0);
  assert.ok(compilers.targetGrade >= 3.0, 'never asks for better than the cap');
  assert.equal(compilers.locked, true);
  const others = capped.rows.filter((row) => row.code !== 'CSEN 1003');
  assert.ok(
    others.some((row) => row.targetGrade < rowOf(free, row.code).targetGrade),
    'at least one other course had to improve',
  );
  assert.ok(points(capped) <= capped.budget + 1e-9);
});

test('rounding repair improves the highest-credit courses first and keeps the budget', () => {
  const plan = planGpa({
    currentGpa: 2.0,
    completedHours: 50,
    targetGpa: 1.9,
    courses: [
      { code: 'BIG 1', creditHours: 8 },
      { code: 'SMALL 1', creditHours: 2 },
      { code: 'MID 1', creditHours: 4 },
    ],
  });
  // B = 1.9 × 64 − 100 = 21.6; uniform level = 21.6 / 14 ≈ 1.543 → snapped up to 1.7 → 23.8 > 21.6.
  assert.equal(plan.status, 'feasible');
  assert.ok(plan.repairSteps > 0, 'rounding needed a repair');
  assert.ok(points(plan) <= 21.6 + 1e-9);
  assert.ok(rowOf(plan, 'BIG 1').targetGrade <= rowOf(plan, 'SMALL 1').targetGrade, 'highest-credit course improved first');
});

test('repeated constraints accumulate and a newer cap on the same course replaces the older one', () => {
  let constraints = mergeConstraints([], [{ courseCode: 'CSEN 1003', bestPossibleGrade: 'C' }]);
  constraints = mergeConstraints(constraints, [{ courseCode: 'CSEN 601', bestPossibleGrade: 'B' }]);
  assert.equal(constraints.length, 2);
  constraints = mergeConstraints(constraints, [{ courseCode: 'csen1003', bestPossibleGrade: 'C+' }]);
  assert.equal(constraints.length, 2);
  assert.equal(constraints.find((c) => c.courseCode === 'csen1003').bestPossibleGrade, 'C+');

  const plan = planGpa({ ...demo, targetGpa: 2.7, constraints });
  assert.equal(rowOf(plan, 'CSEN 1003').cap, 2.7);
  assert.equal(rowOf(plan, 'CSEN 601').cap, 2.0);
  assert.ok(points(plan) <= plan.budget + 1e-9);
});

test('infeasible within the term limit names the cap that causes it', () => {
  const plan = planGpa({
    ...demo,
    targetGpa: 2.6,
    maxTerms: 1,
    constraints: [{ courseCode: 'CSEN 1003', bestPossibleGrade: 4.0 }],
  });
  // B = 2.6 × 124 − 290 = 32.4; best case with the cap = 18 × 0.7 + 6 × 4.0 = 36.6 > 32.4.
  assert.equal(plan.status, 'infeasible');
  assert.deepEqual(plan.bindingConstraints.map((c) => c.courseCode), ['CSEN 1003']);
});

test('target worse than the current GPA only needs passes', () => {
  const plan = planGpa({ ...demo, targetGpa: 3.2 });
  assert.equal(plan.status, 'already_on_track');
  assert.ok(plan.rows.every((row) => row.targetGrade === 4.0));
});

test('target equal to the current GPA is planned normally', () => {
  const plan = planGpa({ ...demo, targetGpa: 2.9 });
  assert.equal(plan.status, 'feasible');
  assert.ok(points(plan) <= plan.budget + 1e-9);
  assert.ok(plan.projectedGpa <= 2.9);
});

test('probation student gets a probation warning', () => {
  const plan = planGpa({ currentGpa: 3.8, completedHours: 60, courses: demoCourses, targetGpa: 3.5 });
  assert.ok(plan.warnings.some((w) => /probation/i.test(w)));
  assert.ok(['feasible', 'needs_more_terms'].includes(plan.status));
});

test('no current courses and 0-credit-hour courses are handled', () => {
  const none = planGpa({ currentGpa: 2.9, completedHours: 100, courses: [], targetGpa: 2.4 });
  assert.equal(none.status, 'no_current_courses');

  const withZero = planGpa({
    ...demo,
    courses: [...demoCourses, { code: 'SEM 001', name: 'Seminar', creditHours: 0 }],
    targetGpa: 2.7,
  });
  assert.equal(rowOf(withZero, 'SEM 001').targetGrade, null);
  assert.ok(withZero.warnings.some((w) => /0 credit hours/.test(w)));
});

test('retake rule removes the old counted attempt from the base', () => {
  const base = applyRetakeRuleToBase({
    currentGpa: 3.0,
    completedHours: 100,
    courses: [{ code: 'CSEN 301', creditHours: 6, previousGradePoint: 5.0, previousAttemptCountedInGpa: true }],
  });
  assert.equal(base.baseHours, 94);
  assert.equal(base.basePoints, 300 - 30);
});

test('invalid target is rejected', () => {
  assert.throws(() => planGpa({ ...demo, targetGpa: 0.2 }), RangeError);
  assert.throws(() => planGpa({ ...demo, targetGpa: 'abc' }), RangeError);
});

test('a target better than the usual 1.7 assumption stays reachable over a long horizon', () => {
  const courses = [
    { code: 'EVAL 701', creditHours: 6 },
    { code: 'EVAL 702', creditHours: 3 },
    { code: 'EVAL 707', creditHours: 12 },
  ];
  const oneTerm = planGpa({ currentGpa: 2, completedHours: 0, courses, targetGpa: 1.3, futureTermHours: 30 });
  const byGraduation = planGpa({ currentGpa: 2, completedHours: 0, courses, targetGpa: 1.3, numTerms: 8, futureTermHours: 30 });
  assert.equal(oneTerm.status, 'feasible');
  assert.equal(byGraduation.status, 'feasible', 'more terms never make a reachable target unreachable');
  assert.ok(byGraduation.projectedGpa <= 1.3 + 1e-9);
  assert.ok(byGraduation.assumptions.some((a) => /keep averaging 1\.3/.test(a)));

  // When it is not reachable, even the best grades this term are worse than the target.
  const hard = planGpa({ ...demo, targetGpa: 1.3, numTerms: 8 });
  assert.equal(hard.status, 'infeasible');
  assert.ok(hard.bestCaseThisTermGpa > 1.3);
});

test('a cap is made up in the other courses, and an impossible term reports the later average needed', () => {
  const courses = [
    { code: 'EVAL 701', creditHours: 6 },
    { code: 'EVAL 702', creditHours: 3 },
    { code: 'EVAL 707', creditHours: 12 },
  ];
  const alice = { currentGpa: 2, completedHours: 0, courses, targetGpa: 1.0, numTerms: 8, futureTermHours: 30 };

  const capA = planGpa({ ...alice, constraints: [{ courseCode: 'EVAL 701', bestPossibleGrade: 'A-' }] });
  assert.equal(capA.status, 'feasible');
  assert.equal(rowOf(capA, 'EVAL 701').targetGrade, 1.3);
  assert.equal(rowOf(capA, 'EVAL 707').targetGrade, 0.7, 'the largest course makes up for the cap');
  assert.ok(capA.projectedGpa <= 1.0 + 1e-9);

  // 6 h at B (2.0) plus 15 h at A+ (0.7) is 22.5 points against a budget of 21: impossible this term.
  const capB = planGpa({ ...alice, constraints: [{ courseCode: 'EVAL 701', bestPossibleGrade: 'B' }] });
  assert.equal(capB.status, 'infeasible');
  assert.deepEqual(capB.bindingConstraints.map((c) => c.courseCode), ['EVAL 701']);
  assert.equal(capB.requiredLaterAverage, 0.99);
});
