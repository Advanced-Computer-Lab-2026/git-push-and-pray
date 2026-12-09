/**
 * Tunable weights and thresholds for Student Risk Radar scoring (0–100 capped sum).
 * Note: GUC uses the German GPA scale (lower is better; >= 3.70 is probation).
 */
export const RISK_CONFIG = Object.freeze({
  maxScore: 100,
  levels: Object.freeze([
    { level: 'Critical', minScore: 70 },
    { level: 'High', minScore: 45 },
    { level: 'Medium', minScore: 20 },
    { level: 'Low', minScore: 0 },
  ]),
  thresholds: Object.freeze({
    probationGpa: 3.7,
    highRiskGpa: 3.3,
    watchGpa: 2.8,
    gpaWorsenDelta: 0.25,
    expectedHoursPerFinishedSemester: 28,
    progressGapHighHours: 24,
    progressGapMediumHours: 12,
    advisingDeadlineWarningDays: 7,
    bachelorCheckMinSemester: 6,
    graduatingSoonMinSemester: 8,
    graduatingSoonMaxRemainingCourses: 12,
  }),
  weights: Object.freeze({
    consecutiveProbation: 35,
    probation: 20,
    highRiskGpa: 12,
    watchGpa: 6,
    gpaWorsened: 8,
    perFailedCourse: 7,
    maxFailedCoursePoints: 18,
    moreThanTwoFailedInSeason: 8,
    blockingFailedCourse: 12,
    perUnattendedCourse: 6,
    maxUnattendedPoints: 12,
    progressGapHigh: 10,
    progressGapMedium: 5,
    graduatingWithoutPlan: 10,
    singleFailedNoExitExam: 8,
    scheduleNotReadyNearDeadline: 10,
    scheduleNotReady: 5,
    pendingSlotChange: 6,
    missingPreferences: 4,
    awaitingPaymentChoice: 10,
    failedPaymentNotRetried: 8,
    outstandingDeferredCharge: 5,
    bachelorIneligible: 8,
  }),
});

export const RISK_LEVELS = Object.freeze(['Critical', 'High', 'Medium', 'Low']);
