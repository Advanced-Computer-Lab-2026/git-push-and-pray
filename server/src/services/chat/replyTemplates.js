import { DEFAULT_GERMAN_GRADE_SCALE } from '../academicProgress/gradeScale.js';

/**
 * Feature 2: plain-text answers built straight from tool results. They are the draft the
 * language model rewords, and the full answer when the model is offline.
 */

export const ESTIMATE_NOTE = 'This is an estimate, not a guarantee.';

export const HELP_TEXT =
  'I can help with your own academic situation: your GPA and standing, your academic history, ' +
  'your degree roadmap and critical path, whether you can take a course, what a course unlocks, ' +
  'your schedule status, and planning grades to reach a target GPA. Try "What courses remain on my roadmap?" ' +
  'or "Plan my GPA to reach 2.5".';

export const OTHER_STUDENT_REFUSAL =
  "I can only discuss your own academic records. I can't share or look up another student's information.";

export const ASK_TARGET =
  'What GPA would you like to reach, and by when: this term, in a number of terms (for example "in 2 terms"), or by graduation?';

/** The clarifying question; once the student has given a horizon, only the target is asked for. */
export function askTarget({ numTerms = null, byGraduation = false } = {}) {
  if (byGraduation) return 'What GPA would you like to reach by graduation? For example "1.7".';
  if (numTerms === 1) return 'What GPA would you like to reach by the end of this term? For example "1.7".';
  if (numTerms > 1) return `What GPA would you like to reach in ${numTerms} terms? For example "1.7".`;
  return ASK_TARGET;
}

const grade = (point) => {
  if (point === null || point === undefined) return 'any pass';
  const letter = DEFAULT_GERMAN_GRADE_SCALE.find((e) => Math.abs(e.point - point) < 1e-9)?.letter;
  return `${Number(point).toFixed(1)}${letter ? ` (${letter})` : ''}`;
};
const list = (items) => items.map((c) => `${c.code} ${c.name}`).join(', ');

function formatProfile(r) {
  return [
    `You are in semester ${r.currentSemester} of ${r.major || 'your major'}.`,
    `Your GPA is ${r.gpa ?? 'not recorded'} and your standing is ${r.standing}${r.onProbation ? ' (probation)' : ''}.`,
    `You have completed ${r.completedHours} of ${r.totalCurriculumHours} curriculum credit hours.`,
    `Your credit-hour allowance is ${r.creditAllowance.maxAllowedHours} hours${r.creditAllowance.reducedForProbation ? ', reduced because of probation' : ''}.`,
  ].join(' ');
}

function formatHistory(r) {
  const lines = [`You have completed ${r.completedCourses.length} course(s).`];
  if (r.currentCourses.length) lines.push(`Current courses: ${list(r.currentCourses)}.`);
  if (r.failedCourses.length) lines.push(`Failed courses to retake: ${list(r.failedCourses)}.`);
  if (r.unattendedCourses.length) lines.push(`Unattended courses: ${list(r.unattendedCourses)}.`);
  lines.push(`${r.remainingCount} course(s) remain in your study plan.`);
  return lines.join(' ');
}

function formatRoadmap(r) {
  const lines = [
    `Your ${r.major || ''} degree roadmap for ${r.term || 'the current term'} is ${r.percentProgress}% complete: ${r.completedHours} of ${r.totalHours} credit hours done, with ${r.remainingHours} hours and ${r.remainingCoursesCount} course(s) remaining.`,
  ];
  if (r.gpa !== null && r.gpa !== undefined) lines.push(`Your GPA is ${r.gpa}; your standing is ${r.standing || 'not recorded'}.`);

  const available = r.courses.filter((course) => course.status === 'available' && course.eligibleThisSemester);
  if (available.length) lines.push(`Available this term: ${list(available.slice(0, 5))}.`);

  const locked = r.courses.filter((course) => course.status === 'locked');
  if (locked.length) {
    const examples = locked.slice(0, 5).map((course) =>
      `${course.code} ${course.name}${course.missingPrereqs?.length ? ` (needs ${course.missingPrereqs.join(', ')})` : ''}`,
    );
    lines.push(`Still locked: ${examples.join('; ')}${locked.length > examples.length ? '; and more' : ''}.`);
  }

  const retakes = r.courses.filter((course) => ['failed', 'unattended'].includes(course.status));
  if (retakes.length) lines.push(`Review these required courses: ${list(retakes.slice(0, 5))}.`);

  if (r.criticalPath.chain.length) {
    lines.push(`Critical path: ${r.criticalPath.chain.join(' -> ')} (${r.criticalPath.minTermsRequired} term(s) minimum).`);
  }
  if (r.earliestGraduationTerm) lines.push(`Earliest estimated graduation: ${r.earliestGraduationTerm}.`);
  if (r.dataWarnings.length) lines.push(`Roadmap note: ${r.dataWarnings[0]}`);
  return lines.join(' ');
}

function formatEligibility(r) {
  if (!r.found) return r.reasons.join(' ');
  if (r.status === 'completed' || r.status === 'in_progress') return r.reasons.join(' ');
  const head = r.eligible
    ? `Yes, you can take ${r.courseCode} ${r.name} in ${r.term}.`
    : `No, you cannot take ${r.courseCode} ${r.name}${r.term ? ` in ${r.term}` : ''} yet.`;
  return [head, ...r.reasons].join(' ');
}

function formatUnlocks(r) {
  if (!r.found) return `I could not find a course called "${r.query}".`;
  if (!r.inMajor) return `${r.courseCode} ${r.name} is not part of your major's study plan, so it unlocks nothing there.`;
  if (!r.direct.length) return `${r.courseCode} ${r.name} is not a prerequisite for any other course in your study plan.`;
  const lines = [`${r.courseCode} ${r.name} directly unlocks ${list(r.direct)}.`];
  if (r.indirect.length) lines.push(`Through those, it later leads to ${list(r.indirect)}.`);
  lines.push('You can see this highlighted on your degree roadmap.');
  return lines.join(' ');
}

function formatSchedule(r) {
  const lines = [`Your schedule status is "${r.workflowStatus}".`];
  if (r.blockingStep) lines.push(`Next step: ${r.blockingStep}.`);
  if (r.advisingDeadline) lines.push(`The advising deadline for ${r.advisingTerm} is ${r.advisingDeadline}.`);
  if (r.pendingSlotChangeRequests) lines.push(`You have ${r.pendingSlotChangeRequests} pending slot-change request(s).`);
  return lines.join(' ');
}

function formatPlan(r) {
  if (r.needsClarification) return askTarget(r);
  if (r.error) return r.error;

  const lines = [];
  if (r.newConstraints?.length) {
    lines.push(`Noted: ${r.newConstraints.map((c) => `${c.courseCode} at best ${grade(r.constraints.find((k) => k.courseCode === c.courseCode)?.cap)}`).join(', ')}.`);
  }
  const rowLines = r.rows
    .filter((row) => row.targetGrade !== null)
    .map((row) => `${row.code} (${row.creditHours} h): ${grade(row.targetGrade)}${row.locked ? ', your cap' : ''}`)
    .join('; ');

  switch (r.status) {
    case 'already_on_track':
      lines.push(`You are already on track for a GPA of ${r.targetGpa}: just passing your current courses keeps you there (projected ${r.projectedGpa}).`);
      break;
    case 'no_current_courses':
      lines.push(`You have no current courses, so your GPA stays ${r.currentGpa} this term. Ask me to plan it over more terms, for example "reach ${r.targetGpa} in 2 terms".`);
      break;
    case 'feasible':
      lines.push(`To move from ${r.currentGpa} to ${r.targetGpa}${r.termsUsed > 1 ? ` within ${r.termsUsed} terms` : ' this term'}, aim for: ${rowLines}.`);
      lines.push(`Projected GPA: ${r.projectedGpa}.`);
      break;
    case 'needs_more_terms':
      lines.push(
        `A GPA of ${r.targetGpa} is not reachable this term: even your best grades give about ${r.bestCaseThisTermGpa}.`,
        `It becomes reachable after ${r.minTermsNeeded} terms if later terms average ${r.assumedFutureTermAverage} over ${r.futureTermHours} credit hours each.`,
        `This term, aim for: ${rowLines}. Projected GPA after ${r.minTermsNeeded} terms: ${r.projectedGpa}.`,
      );
      break;
    case 'infeasible': {
      const laterAtTarget = r.assumedFutureTermAverage === r.targetGpa;
      lines.push(`A GPA of ${r.targetGpa} is not reachable this term: even your best grades give about ${r.bestCaseGpa}.`);
      if (r.bindingConstraints.length) {
        lines.push(
          `The cap on ${r.bindingConstraints.map((c) => `${c.courseCode} (${grade(c.cap)})`).join(' and ')} is what blocks it: ` +
            `your other courses cannot make up the difference, because ${grade(0.7)} is the best grade.`,
        );
      }
      if (r.requiredLaterAverage !== null && r.numTermsRequested > 1) {
        lines.push(
          `With your best grades this term, you could still reach ${r.targetGpa} within ${r.numTermsRequested} terms ` +
            `by averaging ${r.requiredLaterAverage} or better in every later term.`,
        );
      } else {
        lines.push(
          `It is not reachable within ${r.maxTermsChecked} terms either${laterAtTarget ? ` if later terms average ${r.targetGpa}` : ''}.`,
        );
      }
      lines.push('Options: relax a cap, choose a less ambitious target, or plan over more terms.');
      break;
    }
    default:
      break;
  }

  if (r.changes?.length) {
    lines.push(`Compared with the previous plan: ${r.changes.map((c) => `${c.code} now needs ${grade(c.to)} instead of ${grade(c.from)}`).join('; ')}.`);
  }
  if (r.horizonNote) lines.push(r.horizonNote);
  for (const warning of r.warnings || []) lines.push(warning);
  lines.push(`${ESTIMATE_NOTE} It assumes the German scale (0.7 best, 4.0 lowest pass), credit-hour weighting, and that a retake replaces the old grade.`);
  return lines.join(' ');
}

const FORMATTERS = {
  get_my_profile: formatProfile,
  get_my_academic_history: formatHistory,
  get_my_degree_roadmap: formatRoadmap,
  check_course_eligibility: formatEligibility,
  get_course_unlocks: formatUnlocks,
  get_my_schedule_status: formatSchedule,
  plan_gpa: formatPlan,
};

/** Turns tool results into one draft answer. */
export function composeDraft(results = []) {
  return results
    .map(({ name, result }) => {
      if (result?.error && name !== 'plan_gpa') return result.error;
      return FORMATTERS[name] ? FORMATTERS[name](result) : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

export function acceptReply(lastPlan) {
  if (!lastPlan) return 'Glad that helps. Ask me anything else about your courses or GPA.';
  return (
    `Great, we'll keep this plan: target GPA ${lastPlan.targetGpa}, projected ${lastPlan.projectedGpa}` +
    `${lastPlan.termsUsed > 1 ? ` over ${lastPlan.termsUsed} terms` : ' this term'}. ` +
    `${ESTIMATE_NOTE} Good luck, and come back if anything changes.`
  );
}
