import test from 'node:test';
import assert from 'node:assert/strict';
import { RISK_CONFIG } from '../src/config/riskConfig.js';
import { computeRisk, mapScoreToRiskLevel } from '../src/services/riskScoringService.js';

test('computeRisk is deterministic and maps score bands accurately', () => {
  const facts = {
    gpa: 3.85,
    currentSemester: 6,
    consecutiveProbationSemesters: 2,
    onProbation: true,
    gpaWorsened: true,
    gpaDelta: 0.4,
    failedCoursesCount: 3,
    maxFailedInSingleSeason: 3,
    blockingFailedCourses: [{ code: 'CSEN 301', blocksCount: 4 }],
    unattendedCoursesCount: 1,
    completedHours: 80,
    canGraduateWithinYear: false,
    scheduleStatus: 'Draft',
    advisingDeadlineNearOrPassed: true,
    pendingSlotChangeCount: 1,
    hasSubmittedPreferences: false,
    awaitingPaymentChoiceCount: 1,
    failedPaymentNotRetriedCount: 0,
    outstandingDeferredChargeCount: 0,
    bachelorEligibility: { eligible: false, reason: 'Missing RPW 401.' },
  };

  const first = computeRisk(facts);
  const second = computeRisk(facts);
  assert.deepEqual(first, second);
  assert.equal(first.level, 'Critical');
  assert.ok(first.score <= 100);
  assert.equal(first.topReasons.length, 2);
  assert.ok(first.breakdown.every((item) => item.reason && item.actionKey && item.points > 0));
});

test('computeRisk drops score when resolving pending requests or financial flags', () => {
  const baseFacts = {
    gpa: 3.1,
    currentSemester: 7,
    consecutiveProbationSemesters: 0,
    failedCoursesCount: 1,
    blockingFailedCourses: [{ code: 'CSEN 301', blocksCount: 3 }],
    completedHours: 140,
    canGraduateWithinYear: true,
    hasAcceptedGraduationPlan: true,
    hasExitExamRequest: true,
    scheduleStatus: 'Draft',
    advisingDeadlineNearOrPassed: false,
    pendingSlotChangeCount: 1,
    hasSubmittedPreferences: true,
    awaitingPaymentChoiceCount: 1,
    failedPaymentNotRetriedCount: 1,
  };

  const before = computeRisk(baseFacts);
  const after = computeRisk({
    ...baseFacts,
    pendingSlotChangeCount: 0,
    awaitingPaymentChoiceCount: 0,
    failedPaymentNotRetriedCount: 0,
    scheduleStatus: 'Processed',
  });

  assert.ok(after.score < before.score);
  assert.equal(
    before.score - after.score,
    RISK_CONFIG.weights.pendingSlotChange +
      RISK_CONFIG.weights.awaitingPaymentChoice +
      RISK_CONFIG.weights.failedPaymentNotRetried +
      RISK_CONFIG.weights.scheduleNotReady,
  );
});

test('computeRisk assigns Low risk for healthy student and checks level thresholds', () => {
  const healthy = computeRisk({
    gpa: 1.5,
    currentSemester: 5,
    completedHours: 120,
    failedCoursesCount: 0,
    unattendedCoursesCount: 0,
    scheduleStatus: 'Processed',
    hasSubmittedPreferences: true,
  });

  assert.equal(healthy.score, 0);
  assert.equal(healthy.level, 'Low');
  assert.deepEqual(healthy.breakdown, []);
  assert.equal(mapScoreToRiskLevel(70), 'Critical');
  assert.equal(mapScoreToRiskLevel(45), 'High');
  assert.equal(mapScoreToRiskLevel(20), 'Medium');
  assert.equal(mapScoreToRiskLevel(19), 'Low');
});
