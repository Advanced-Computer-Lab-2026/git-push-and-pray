import { RISK_CONFIG } from '../config/riskConfig.js';

export function mapScoreToRiskLevel(score, levels = RISK_CONFIG.levels) {
  for (const band of levels) {
    if (score >= band.minScore) return band.level;
  }
  return 'Low';
}

function addSignal(signals, { key, category, label, points, reason, actionKey, actionLabel }) {
  if (!points || points <= 0) return;
  signals.push({
    key,
    category,
    label,
    points,
    reason,
    actionKey,
    actionLabel,
  });
}

/**
 * Pure deterministic risk scoring function for an advising student.
 * Accepts normalized `studentFacts` gathered from existing models and returns
 * `{ score, level, breakdown, topReasons, signalKeys }`.
 */
export function computeRisk(studentFacts = {}, config = RISK_CONFIG) {
  const { thresholds, weights } = config;
  const signals = [];

  const gpa = studentFacts.gpa != null && Number.isFinite(Number(studentFacts.gpa))
    ? Number(studentFacts.gpa)
    : null;
  const currentSemester = Number(studentFacts.currentSemester) || 1;
  const consecutiveProbation = Number(studentFacts.consecutiveProbationSemesters) || 0;
  const onProbation = Boolean(
    studentFacts.onProbation ||
    consecutiveProbation >= 1 ||
    (gpa !== null && gpa >= thresholds.probationGpa),
  );

  // 1. Academic standing & consecutive probation
  if (consecutiveProbation >= 2) {
    addSignal(signals, {
      key: 'consecutive_probation',
      category: 'Academic Standing',
      label: 'Consecutive probation',
      points: weights.consecutiveProbation,
      reason: `${consecutiveProbation} consecutive probation semesters (termination warning).`,
      actionKey: 'academic-history',
      actionLabel: 'View academic history',
    });
  } else if (onProbation) {
    addSignal(signals, {
      key: 'probation',
      category: 'Academic Standing',
      label: 'On probation',
      points: weights.probation,
      reason: gpa !== null
        ? `Academic standing on probation (GPA ${gpa.toFixed(2)}).`
        : 'Academic standing is currently on probation.',
      actionKey: 'academic-history',
      actionLabel: 'View academic history',
    });
  }

  // 2. GPA level & trend (German scale: higher number = worse GPA)
  if (gpa !== null) {
    if (gpa >= thresholds.highRiskGpa) {
      addSignal(signals, {
        key: 'gpa_threshold',
        category: 'GPA',
        label: 'Critical GPA level',
        points: weights.highRiskGpa,
        reason: `GPA ${gpa.toFixed(2)} is near or above the ${thresholds.probationGpa.toFixed(2)} probation threshold.`,
        actionKey: 'academic-history',
        actionLabel: 'View academic history',
      });
    } else if (gpa >= thresholds.watchGpa) {
      addSignal(signals, {
        key: 'gpa_watch',
        category: 'GPA',
        label: 'Elevated GPA watch',
        points: weights.watchGpa,
        reason: `GPA ${gpa.toFixed(2)} is elevated (watch threshold ${thresholds.watchGpa.toFixed(2)}).`,
        actionKey: 'academic-history',
        actionLabel: 'View academic history',
      });
    }
  }

  if (studentFacts.gpaWorsened) {
    const delta = Number(studentFacts.gpaDelta);
    addSignal(signals, {
      key: 'gpa_worsened',
      category: 'GPA',
      label: 'Worsening GPA trend',
      points: weights.gpaWorsened,
      reason: Number.isFinite(delta) && delta > 0
        ? `GPA worsened by +${delta.toFixed(2)} over recent terms.`
        : 'GPA worsened over recent terms.',
      actionKey: 'roadmap',
      actionLabel: 'View roadmap',
    });
  }

  // 3. Failed courses, >2 in a season, and prerequisite-blocking failures
  const failedCount = Number(studentFacts.failedCoursesCount) || 0;
  if (failedCount > 0) {
    const pts = Math.min(weights.maxFailedCoursePoints, failedCount * weights.perFailedCourse);
    addSignal(signals, {
      key: 'failed_courses',
      category: 'Course Failures',
      label: 'Failed courses',
      points: pts,
      reason: `${failedCount} failed course${failedCount === 1 ? '' : 's'} awaiting completion.`,
      actionKey: 'draft-courses',
      actionLabel: 'Open draft schedule',
    });
  }

  if (Number(studentFacts.maxFailedInSingleSeason) > 2) {
    addSignal(signals, {
      key: 'failed_season_spike',
      category: 'Course Failures',
      label: '>2 failed in a season',
      points: weights.moreThanTwoFailedInSeason,
      reason: `${studentFacts.maxFailedInSingleSeason} courses failed in a single term.`,
      actionKey: 'academic-history',
      actionLabel: 'View academic history',
    });
  }

  const blockingFailed = studentFacts.blockingFailedCourses || [];
  if (blockingFailed.length > 0) {
    const totalUnlockedBlocked = blockingFailed.reduce((sum, item) => sum + (Number(item.blocksCount) || 0), 0);
    const sampleCodes = blockingFailed.slice(0, 2).map((item) => item.code).join(', ');
    addSignal(signals, {
      key: 'blocking_failed_course',
      category: 'Course Failures',
      label: 'Blocking failed course',
      points: weights.blockingFailedCourse,
      reason: `Failed prerequisite ${sampleCodes} blocks ${totalUnlockedBlocked} downstream course${totalUnlockedBlocked === 1 ? '' : 's'}.`,
      actionKey: 'roadmap',
      actionLabel: 'View roadmap',
    });
  }

  // 4. Unattended courses
  const unattendedCount = Number(studentFacts.unattendedCoursesCount) || 0;
  if (unattendedCount > 0) {
    addSignal(signals, {
      key: 'unattended_courses',
      category: 'Course Failures',
      label: 'Unattended courses',
      points: Math.min(weights.maxUnattendedPoints, unattendedCount * weights.perUnattendedCourse),
      reason: `${unattendedCount} unattended mandatory course${unattendedCount === 1 ? '' : 's'}.`,
      actionKey: 'draft-courses',
      actionLabel: 'Open draft schedule',
    });
  }

  // 5. Progress gap vs expected hours
  const completedHours = Number(studentFacts.completedHours) || 0;
  const expectedHours = Math.max(0, (currentSemester - 1) * thresholds.expectedHoursPerFinishedSemester);
  const progressGap = Math.max(0, expectedHours - completedHours);
  if (expectedHours > 0 && progressGap >= thresholds.progressGapHighHours) {
    addSignal(signals, {
      key: 'progress_gap',
      category: 'Degree Progress',
      label: 'Large progress gap',
      points: weights.progressGapHigh,
      reason: `Completed ${completedHours} hrs vs ~${expectedHours} expected for semester ${currentSemester} (${progressGap} hrs behind).`,
      actionKey: 'roadmap',
      actionLabel: 'View roadmap',
    });
  } else if (expectedHours > 0 && progressGap >= thresholds.progressGapMediumHours) {
    addSignal(signals, {
      key: 'progress_gap',
      category: 'Degree Progress',
      label: 'Progress gap',
      points: weights.progressGapMedium,
      reason: `Completed ${completedHours} hrs vs ~${expectedHours} expected for semester ${currentSemester} (${progressGap} hrs behind).`,
      actionKey: 'roadmap',
      actionLabel: 'View roadmap',
    });
  }

  // 6. Graduation pressure (matches creditHours.js graduating-within-one-year rule)
  const canGraduateWithinYear = Boolean(
    studentFacts.canGraduateWithinYear ||
    currentSemester >= thresholds.graduatingSoonMinSemester,
  );
  if (canGraduateWithinYear && !studentFacts.hasAcceptedGraduationPlan && !studentFacts.degreeCompleted) {
    addSignal(signals, {
      key: 'missing_graduation_plan',
      category: 'Graduation',
      label: 'No accepted graduation plan',
      points: weights.graduatingWithoutPlan,
      reason: 'Eligible to graduate within a year with no accepted graduation plan.',
      actionKey: 'graduation-plan',
      actionLabel: 'Create graduation plan',
    });
  }

  if (canGraduateWithinYear && failedCount === 1 && !studentFacts.hasExitExamRequest) {
    addSignal(signals, {
      key: 'single_failed_no_exit_exam',
      category: 'Graduation',
      label: 'No exit-exam request',
      points: weights.singleFailedNoExitExam,
      reason: 'Single failed course remaining near graduation with no exit-exam request.',
      actionKey: 'graduation-plan',
      actionLabel: 'Create graduation plan',
    });
  }

  // 7. Scheduling workflow & preferences
  const scheduleStatus = String(studentFacts.scheduleStatus || 'Not Started');
  const scheduleNotReady = ['Not Started', 'Draft', 'Reopened'].includes(scheduleStatus);
  if (scheduleNotReady) {
    const nearDeadline = Boolean(studentFacts.advisingDeadlineNearOrPassed);
    addSignal(signals, {
      key: 'schedule_not_ready',
      category: 'Scheduling',
      label: nearDeadline ? 'Unfinished schedule near deadline' : 'Schedule not finalized',
      points: nearDeadline ? weights.scheduleNotReadyNearDeadline : weights.scheduleNotReady,
      reason: nearDeadline
        ? `Schedule is still "${scheduleStatus}" with the advising deadline near or passed.`
        : `Schedule status is still "${scheduleStatus}".`,
      actionKey: 'auto-builder',
      actionLabel: 'Auto-build schedule',
    });
  }

  const pendingSlotChanges = Number(studentFacts.pendingSlotChangeCount) || 0;
  if (pendingSlotChanges > 0) {
    addSignal(signals, {
      key: 'pending_slot_change',
      category: 'Scheduling',
      label: 'Pending slot-change request',
      points: weights.pendingSlotChange,
      reason: `${pendingSlotChanges} pending slot-change request${pendingSlotChanges === 1 ? '' : 's'} unresolved.`,
      actionKey: 'slot-changes',
      actionLabel: 'Review slot changes',
    });
  }

  if (scheduleStatus !== 'Processed' && !studentFacts.hasSubmittedPreferences) {
    addSignal(signals, {
      key: 'missing_preferences',
      category: 'Scheduling',
      label: 'No scheduling preferences',
      points: weights.missingPreferences,
      reason: 'Student has not submitted scheduling preferences for the active term.',
      actionKey: 'advising-preferences',
      actionLabel: 'View preferences',
    });
  }

  // 8. Financial flags (Extra Hours)
  if (Number(studentFacts.awaitingPaymentChoiceCount) > 0) {
    addSignal(signals, {
      key: 'awaiting_payment_choice',
      category: 'Finance',
      label: 'Awaiting payment choice',
      points: weights.awaitingPaymentChoice,
      reason: `${studentFacts.awaitingPaymentChoiceCount} approved extra-hours request awaiting payment choice.`,
      actionKey: 'extra-hours',
      actionLabel: 'Request extra hours',
    });
  }

  if (Number(studentFacts.failedPaymentNotRetriedCount) > 0) {
    addSignal(signals, {
      key: 'failed_payment_unretried',
      category: 'Finance',
      label: 'Failed payment not retried',
      points: weights.failedPaymentNotRetried,
      reason: 'Failed extra-hours payment has not been retried or settled.',
      actionKey: 'extra-hours',
      actionLabel: 'Request extra hours',
    });
  }

  if (Number(studentFacts.outstandingDeferredChargeCount) > 0) {
    addSignal(signals, {
      key: 'outstanding_deferred_charge',
      category: 'Finance',
      label: 'Outstanding deferred charge',
      points: weights.outstandingDeferredCharge,
      reason: 'Student has an outstanding deferred extra-hours charge.',
      actionKey: 'extra-hours',
      actionLabel: 'Request extra hours',
    });
  }

  // 9. Bachelor-project eligibility in relevant semesters
  if (
    currentSemester >= thresholds.bachelorCheckMinSemester &&
    studentFacts.bachelorEligibility &&
    studentFacts.bachelorEligibility.eligible === false
  ) {
    addSignal(signals, {
      key: 'bachelor_ineligible',
      category: 'Bachelor Project',
      label: 'Bachelor project ineligible',
      points: weights.bachelorIneligible,
      reason: `Bachelor-project eligibility issue: ${studentFacts.bachelorEligibility.reason || 'Requirements incomplete.'}`,
      actionKey: 'roadmap',
      actionLabel: 'View roadmap',
    });
  }

  const breakdown = [...signals].sort((a, b) => b.points - a.points || a.key.localeCompare(b.key));
  const rawScore = breakdown.reduce((sum, item) => sum + item.points, 0);
  const score = Math.min(config.maxScore, Math.max(0, Math.round(rawScore)));
  const level = mapScoreToRiskLevel(score, config.levels);

  return {
    score,
    level,
    breakdown,
    topReasons: breakdown.slice(0, 2).map((item) => item.reason),
    signalKeys: breakdown.map((item) => item.key),
  };
}
