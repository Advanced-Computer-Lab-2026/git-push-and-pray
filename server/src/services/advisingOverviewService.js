import Course from '../models/Course.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import WorkflowAction from '../models/WorkflowAction.js';
import { SCHEDULE_STATUS } from '../constants/scheduleStatus.js';
import { BLOCKING_STEPS } from '../constants/workflow.js';
import { calculateCreditAllowance } from '../utils/creditHours.js';
import { loadCompletedResults } from '../utils/transcript.js';
import { toCodeKey } from './courseImportService.js';
import { computeWorkflowState } from './workflowStatusService.js';

const ENGLISH_CODES = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'];

export function curriculumSemester(course, major) {
  const semesters = (course.additionalCohorts || [])
    .filter((cohort) => cohort.major === major)
    .map((cohort) => cohort.semester);
  if (!course.major || course.major === 'All' || course.major === major) {
    semesters.push(course.recommendedSemester || 0);
  }
  return semesters.length ? Math.min(...semesters) : null;
}

export async function getBachelorEligibility(profile, results, courseCatalog = null) {
  if (!['CS', 'DMET'].includes(profile.major)) {
    return { eligible: false, reason: 'A declared CS or DMET major is required.' };
  }
  const courses = courseCatalog
    ? courseCatalog.filter((course) =>
        ((course.recommendedSemester >= 1 && course.recommendedSemester <= 6) &&
          (course.major === undefined || [profile.major, 'All', null, ''].includes(course.major))) ||
        (course.additionalCohorts || []).some((cohort) =>
          cohort.major === profile.major && cohort.semester >= 1 && cohort.semester <= 6))
    : await Course.find({
        $or: [
          { recommendedSemester: { $gte: 1, $lte: 6 }, major: { $in: [profile.major, 'All', null, ''] } },
          { additionalCohorts: { $elemMatch: { major: profile.major, semester: { $gte: 1, $lte: 6 } } } },
        ],
      }).select('code major recommendedSemester additionalCohorts').lean();
  const passed = new Set(results.filter((result) => result.passed).map((result) => toCodeKey(result.course.code)));
  const failed = new Set(results.filter((result) => !result.passed).map((result) => toCodeKey(result.course.code)));
  const missingEnglish = ENGLISH_CODES.filter((code) => !passed.has(toCodeKey(code)));
  if (missingEnglish.length) {
    return { eligible: false, reason: `Complete all English courses including RPW. Remaining: ${missingEnglish.join(', ')}.` };
  }
  if (!courses.some((course) => curriculumSemester(course, profile.major) === 6)) {
    return { eligible: false, reason: 'The semester 1–6 curriculum is incomplete in the course catalog.' };
  }
  const incomplete = [...new Set(courses.map((course) => toCodeKey(course.code)))].filter((code) => !passed.has(code));
  const eligible = incomplete.length <= 2 && incomplete.every((code) => failed.has(code));
  return {
    eligible,
    reason: eligible
      ? null
      : 'Complete semesters 1–6. Up to two outstanding failed courses are permitted.',
  };
}

export async function loadAdvisingOverview(profile, schedule, term) {
  const termFilter = term ? { term: term._id } : {};
  const [results, actions, extraRequests] = await Promise.all([
    loadCompletedResults(String(profile.user._id)),
    WorkflowAction.find({ studentProfile: profile._id, ...termFilter }).sort({ occurredAt: 1, _id: 1 }).lean(),
    ExtraHoursRequest.find({ studentProfile: profile._id, ...termFilter }).select('status').lean(),
  ]);
  const creditAllowance = calculateCreditAllowance(profile);
  const workflow = computeWorkflowState({ role: profile.user.role, actions, term });
  const statuses = new Set(extraRequests.map((request) => request.status));
  let scheduleStatus = workflow.workflowStatus;
  if (schedule?.status === SCHEDULE_STATUS.PROCESSED) scheduleStatus = 'Processed';
  else if (statuses.has('Pending Approval') || statuses.has('Pending')) scheduleStatus = 'Pending Approval';
  else if (statuses.has('Awaiting Payment Choice')) scheduleStatus = 'Awaiting Payment Choice';
  else if (statuses.has('Deferred to Next Installment')) scheduleStatus = 'Deferred to Next Installment';
  else if (schedule?.status === SCHEDULE_STATUS.READY) {
    if (statuses.has('Paid')) scheduleStatus = 'Ready to Process';
    else if (!['Change Request Pending', 'Ready to Process'].includes(scheduleStatus)) {
      scheduleStatus = 'Ready for Student Review';
    }
  } else if (schedule?.status === SCHEDULE_STATUS.DRAFT) {
    scheduleStatus = schedule.reopenedAt ? 'Reopened' : 'Draft';
  } else if (term) scheduleStatus = 'Not Started';

  return {
    advisingReason: profile.advisingReason || (creditAllowance.isProbationReduced ? 'Probation' : null),
    standardAllowance: creditAllowance.standardAllowance,
    isProbation: creditAllowance.isProbationReduced,
    scheduleStatus,
    blockingStep: BLOCKING_STEPS.advising[scheduleStatus] ?? null,
    bachelorEligibility: await getBachelorEligibility(profile, results),
  };
}
