import AcademicTerm from '../../models/AcademicTerm.js';
import Course from '../../models/Course.js';
import CourseOffering from '../../models/CourseOffering.js';
import SlotChangeRequest from '../../models/SlotChangeRequest.js';
import { SLOT_CHANGE_STATUS } from '../../constants/slotChange.js';
import {
  buildCourseGraph,
  computeCourseStatusesFromData,
  getStudentProgress,
  getUnlocksFromGraph,
  resolveRelevantTerm,
  resolveStudentProfile,
} from '../academicProgress/index.js';
import { DEFAULT_GERMAN_GRADE_SCALE } from '../academicProgress/gradeScale.js';
import { GPA_PLANNER_DEFAULTS, mergeConstraints, planGpa } from './gpaPlanner.js';
import { resolveCourseRef } from './intentParser.js';
import { getRoadmapForStudent } from '../roadmapService.js';

const MAX_PLAN_TERMS = GPA_PLANNER_DEFAULTS.maxTerms;

/**
 * Feature 2: the chatbot's server-side tools. Every tool is read-only and always works on
 * the logged-in student (ctx.userId); none accepts a student id from the model.
 * No tool exposes the staff-only Risk Radar score.
 */

export const roadmapLink = (code) => `/roadmap?highlight=${encodeURIComponent(code)}`;
const termLabel = (term) => (term?.season ? `${term.season} ${term.academicYear || ''}`.trim() : 'the upcoming term');

/** Per-request context: caches the student's records so several tools share one load. */
export function createToolContext({ userId, session }) {
  const cache = new Map();
  const once = (key, loader) => {
    // Promise.resolve().then(...) runs a Mongoose query once; awaiting a raw query twice re-runs it.
    if (!cache.has(key)) cache.set(key, Promise.resolve().then(loader));
    return cache.get(key);
  };

  const ctx = {
    userId: String(userId),
    session,
    profile: () => once('profile', () => resolveStudentProfile(ctx.userId)),
    progress: () => once('progress', () => getStudentProgress(ctx.userId)),
    term: () => once('term', () => resolveRelevantTerm()),
    catalog: () => once('catalog', () => Course.find({}).select('code name creditHours').lean()),
    graph: () => once('graph', async () => buildCourseGraph((await ctx.profile()).major)),
    roadmap: () => once('roadmap', () => getRoadmapForStudent(ctx.userId)),
    statuses: () =>
      once('statuses', async () => {
        const [graph, progress, profile, term] = await Promise.all([ctx.graph(), ctx.progress(), ctx.profile(), ctx.term()]);
        return computeCourseStatusesFromData({ graph, progress, profile, term });
      }),
  };
  return ctx;
}

async function resolveCourse(ctx, ref) {
  const text = String(ref ?? '').slice(0, 80);
  const catalog = await ctx.catalog();
  return { text, course: resolveCourseRef(text, catalog) };
}

async function getMyProfile(ctx) {
  const progress = await ctx.progress();
  return {
    name: progress.student.fullName,
    studentId: progress.student.studentId,
    major: progress.student.major,
    currentSemester: progress.currentSemester,
    gpa: progress.gpa,
    standing: progress.standing,
    onProbation: progress.isProbation,
    completedHours: progress.completedHours,
    totalCurriculumHours: progress.totalCurriculumHours,
    creditAllowance: {
      maxAllowedHours: progress.creditAllowance.maxAllowedHours,
      standardAllowance: progress.creditAllowance.standardAllowance,
      reducedForProbation: progress.creditAllowance.isProbationReduced,
    },
  };
}

async function getMyAcademicHistory(ctx) {
  const progress = await ctx.progress();
  const brief = (c) => ({ code: c.code, name: c.name, creditHours: c.creditHours });
  return {
    completedCourses: progress.completedCourses.map((c) => ({ ...brief(c), grade: c.grade || null })),
    currentCourses: progress.inProgressCourses.map(brief),
    failedCourses: progress.failedCourses.map(brief),
    unattendedCourses: progress.unattendedCourses.map(brief),
    remainingCourses: progress.remainingCourses.slice(0, 40).map((c) => ({ ...brief(c), semester: c.recommendedSemester })),
    remainingCount: progress.remainingCourses.length,
  };
}

async function getMyDegreeRoadmap(ctx) {
  const roadmap = await ctx.roadmap();
  return {
    major: roadmap.student.major,
    currentSemester: roadmap.student.currentSemester,
    gpa: roadmap.student.gpa,
    standing: roadmap.student.standing,
    completedHours: roadmap.student.completedHours,
    totalHours: roadmap.student.totalHours,
    remainingHours: roadmap.student.remainingHours,
    percentProgress: roadmap.student.percentProgress,
    completedCoursesCount: roadmap.student.completedCoursesCount,
    inProgressCoursesCount: roadmap.student.inProgressCoursesCount,
    failedCoursesCount: roadmap.student.failedCoursesCount,
    unattendedCoursesCount: roadmap.student.unattendedCoursesCount,
    remainingCoursesCount: roadmap.student.remainingCoursesCount,
    term: roadmap.term?.season && roadmap.term?.academicYear
      ? `${roadmap.term.season} ${roadmap.term.academicYear}`
      : null,
    courses: roadmap.nodes.map((course) => ({
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      semester: course.semester,
      status: course.status,
      offeringSeasons: course.offeringSeasons,
      prerequisites: course.prerequisites,
      missingPrereqs: course.missingPrereqs,
      directUnlocks: course.directUnlocks,
      onCriticalPath: course.onCriticalPath,
      eligibleThisSemester: course.eligibleThisSemester,
      isElectiveSlot: course.isElectiveSlot,
    })),
    criticalPath: {
      chain: roadmap.criticalPath.chain,
      minTermsRequired: roadmap.criticalPath.minTermsRequired,
      termSchedule: roadmap.criticalPath.termSchedule.map(({ code, season, academicYear }) => ({
        code,
        season,
        academicYear,
      })),
    },
    earliestGraduationTerm: roadmap.earliestGraduationTerm
      ? `${roadmap.earliestGraduationTerm.season} ${roadmap.earliestGraduationTerm.academicYear}`
      : null,
    dataWarnings: roadmap.dataWarnings,
    link: '/roadmap',
  };
}

async function checkCourseEligibility(ctx, { courseCode } = {}) {
  const { text, course } = await resolveCourse(ctx, courseCode);
  if (!course) return { found: false, query: text, eligible: false, reasons: [`I could not find a course called "${text}".`] };

  const [statuses, profile, progress] = await Promise.all([ctx.statuses(), ctx.profile(), ctx.progress()]);
  const term = statuses.term;
  const entry = statuses.courses.find((c) => c.code === course.code);
  if (!entry) {
    return {
      found: true,
      courseCode: course.code,
      name: course.name,
      eligible: false,
      reasons: [`${course.code} is not part of the ${profile.major} curriculum.`],
    };
  }

  const reasons = [];
  let eligible = false;
  switch (entry.status) {
    case 'completed':
      reasons.push(`You already completed ${entry.code}${entry.grade ? ` with grade ${entry.grade}` : ''}.`);
      break;
    case 'in_progress':
      reasons.push(`You are taking ${entry.code} this term.`);
      break;
    case 'failed':
      eligible = true;
      reasons.push(`You failed ${entry.code} before, so it is a mandatory retake in your next schedule.`);
      break;
    case 'locked':
      reasons.push(`${entry.code} is locked: complete ${entry.missingPrereqs.join(', ')} first.`);
      break;
    case 'not_offered_this_season':
      reasons.push(`${entry.code} is offered in ${entry.offeringSeasons.join(' / ') || 'another season'} only, not in ${termLabel(term)}.`);
      break;
    default:
      if (entry.eligibleThisSemester) {
        eligible = true;
        reasons.push(`All prerequisites of ${entry.code} are done and it is offered in ${termLabel(term)}.`);
      } else {
        reasons.push(
          `${entry.code} belongs to semester ${entry.semester} of the study plan and you are in semester ${progress.currentSemester}.`,
        );
      }
  }

  let publishedOffering = null;
  if (eligible && term.id) {
    publishedOffering = Boolean(
      await CourseOffering.exists({ course: entry.courseId, term: term.id, published: true }),
    );
    if (!publishedOffering) {
      eligible = false;
      reasons.push(`There is no published offering of ${entry.code} for ${termLabel(term)} yet.`);
    }
  }

  const allowance = progress.creditAllowance.maxAllowedHours;
  if (eligible && entry.creditHours > allowance) {
    eligible = false;
    reasons.push(`${entry.code} has ${entry.creditHours} credit hours, more than your allowance of ${allowance}.`);
  }

  return {
    found: true,
    courseCode: entry.code,
    name: entry.name,
    creditHours: entry.creditHours,
    status: entry.status,
    eligible,
    missingPrereqs: entry.missingPrereqs,
    term: termLabel(term),
    creditAllowance: allowance,
    publishedOffering,
    reasons,
    link: roadmapLink(entry.code),
  };
}

async function getCourseUnlocks(ctx, { courseCode } = {}) {
  const { text, course } = await resolveCourse(ctx, courseCode);
  if (!course) return { found: false, query: text, direct: [], indirect: [] };
  const unlocks = getUnlocksFromGraph(await ctx.graph(), course.code);
  if (!unlocks.found) {
    return { found: true, inMajor: false, courseCode: course.code, name: course.name, direct: [], indirect: [] };
  }
  const brief = (c) => ({ code: c.code, name: c.name });
  return {
    found: true,
    inMajor: true,
    courseCode: unlocks.courseCode,
    name: course.name,
    direct: unlocks.direct.map(brief),
    indirect: unlocks.transitive.filter((c) => c.distance > 1).map(brief),
    link: roadmapLink(unlocks.courseCode),
  };
}

async function getMyScheduleStatus(ctx) {
  const profile = await ctx.profile();
  const [term, pendingSlotChanges] = await Promise.all([
    AcademicTerm.findOne({ status: { $in: ['Active', 'Upcoming'] }, 'dates.advisingDeadline': { $gt: new Date() } })
      .sort({ 'dates.advisingDeadline': 1 })
      .select('season academicYear dates.advisingDeadline')
      .lean(),
    SlotChangeRequest.countDocuments({ studentProfile: profile._id, status: SLOT_CHANGE_STATUS.PENDING }),
  ]);
  return {
    workflowStatus: profile.workflowStatus || profile.scheduleStatus || 'Not Started',
    blockingStep: profile.blockingStep || null,
    advisingTerm: term ? termLabel(term) : null,
    advisingDeadline: term?.dates?.advisingDeadline ? new Date(term.dates.advisingDeadline).toISOString().slice(0, 10) : null,
    pendingSlotChangeRequests: pendingSlotChanges,
    link: '/advising',
  };
}

function planSummary(plan) {
  return {
    status: plan.status,
    targetGpa: plan.targetGpa,
    projectedGpa: plan.projectedGpa,
    termsUsed: plan.termsUsed,
    rows: plan.rows.map((row) => ({ code: row.code, targetGrade: row.targetGrade })),
  };
}

function compareWithPrevious(previous, plan) {
  if (!previous?.rows?.length) return [];
  const before = new Map(previous.rows.map((row) => [row.code, row.targetGrade]));
  return plan.rows
    .filter((row) => before.has(row.code) && before.get(row.code) !== null && row.targetGrade !== null)
    .filter((row) => Math.abs(before.get(row.code) - row.targetGrade) > 1e-9)
    .map((row) => ({ code: row.code, name: row.name, from: before.get(row.code), to: row.targetGrade }));
}

async function planMyGpa(ctx, args = {}) {
  const state = ctx.session.plannerState || {};
  const newTarget = args.targetGpa !== undefined && args.targetGpa !== null && Number.isFinite(Number(args.targetGpa));
  const target = newTarget ? Number(args.targetGpa) : state.targetGpa;
  if (!Number.isFinite(target)) {
    // Remember the horizon already given, so the next answer only has to name the target.
    const pending = {
      numTerms: Number.isInteger(args.numTerms) ? args.numTerms : null,
      byGraduation: Boolean(args.byGraduation),
      constraints: Array.isArray(args.constraints) ? args.constraints.slice(0, 10) : [],
    };
    ctx.session.plannerState = { ...(ctx.session.plannerState?.toObject?.() ?? state), pendingPlan: pending };
    return { needsClarification: 'target', ...pending };
  }

  const progress = await ctx.progress();
  if (!Number.isFinite(Number(progress.gpa))) {
    return { error: 'Your GPA is not recorded yet, so I cannot plan it.' };
  }

  const futureTermHours = progress.creditAllowance.maxAllowedHours;
  let numTerms = Number.isInteger(args.numTerms) ? args.numTerms : null;
  let horizonNote = null;
  if (numTerms === null && args.byGraduation) {
    const remainingHours = progress.remainingCourses.reduce((sum, c) => sum + (Number(c.creditHours) || 0), 0);
    numTerms = 1 + Math.ceil(remainingHours / Math.max(1, futureTermHours));
    horizonNote =
      numTerms > MAX_PLAN_TERMS
        ? `Graduation is about ${numTerms} terms away (${remainingHours} remaining credit hours); I planned over ${MAX_PLAN_TERMS} terms, the furthest I look ahead.`
        : `"By graduation" is taken as ${numTerms} terms from your ${remainingHours} remaining credit hours.`;
  }
  if (numTerms === null && newTarget) {
    numTerms = 1;
    horizonNote = 'I planned for the end of this term. Say "in 2 terms" or "by graduation" to plan over a longer period.';
  }
  if (numTerms === null) numTerms = state.numTerms || 1;
  numTerms = Math.min(MAX_PLAN_TERMS, Math.max(1, numTerms));

  const incoming = (Array.isArray(args.constraints) ? args.constraints : [])
    .slice(0, 10)
    .filter((c) => c && typeof c.courseCode === 'string' && c.bestPossibleGrade !== undefined);
  const constraints = mergeConstraints(state.constraints || [], incoming);

  const plan = planGpa({
    currentGpa: Number(progress.gpa),
    completedHours: progress.completedHours,
    courses: progress.inProgressCourses.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours })),
    targetGpa: target,
    numTerms,
    constraints,
    futureTermHours,
    scale: DEFAULT_GERMAN_GRADE_SCALE,
  });

  const changes = compareWithPrevious(state.lastPlan, plan);
  ctx.session.plannerState = {
    targetGpa: target,
    numTerms,
    constraints: constraints.map((c) => ({ courseCode: c.courseCode, bestPossibleGrade: c.bestPossibleGrade })),
    lastPlan: planSummary(plan),
    pendingPlan: null,
  };
  // The default this-term note is only useful when the plan actually fits in this term.
  const showNote = horizonNote && (args.byGraduation || plan.status === 'feasible');
  return { ...plan, changes, newConstraints: incoming, horizonNote: showNote ? horizonNote : null, link: '/academic-history' };
}

const courseCodeParam = {
  type: 'object',
  properties: { courseCode: { type: 'string', description: 'Course code like "CSEN 301" or a course name.' } },
  required: ['courseCode'],
};

/** Tool registry: Ollama tool definitions plus the server functions that run them. */
export const CHAT_TOOLS = Object.freeze({
  get_my_profile: {
    description: "The student's major, semester, GPA, academic standing, completed hours and credit-hour allowance.",
    parameters: { type: 'object', properties: {} },
    run: getMyProfile,
  },
  get_my_academic_history: {
    description: "The student's completed courses with grades, current courses, failed, unattended and remaining courses.",
    parameters: { type: 'object', properties: {} },
    run: getMyAcademicHistory,
  },
  get_my_degree_roadmap: {
    description:
      "The signed-in student's complete degree roadmap: course statuses, prerequisites, eligible courses, remaining credits, critical path and earliest graduation estimate.",
    parameters: { type: 'object', properties: {} },
    run: getMyDegreeRoadmap,
  },
  check_course_eligibility: {
    description: 'Whether the student can take a course in the upcoming term, with the exact reason.',
    parameters: courseCodeParam,
    run: checkCourseEligibility,
  },
  get_course_unlocks: {
    description: 'Which later courses a course unlocks (directly and indirectly) in the student’s major.',
    parameters: courseCodeParam,
    run: getCourseUnlocks,
  },
  get_my_schedule_status: {
    description: "The student's scheduling workflow status, the step blocking it, and the advising deadline.",
    parameters: { type: 'object', properties: {} },
    run: getMyScheduleStatus,
  },
  plan_gpa: {
    description:
      'Plans the grades needed in current courses to reach a target GPA (German scale, lower is better). Remembers earlier grade caps.',
    parameters: {
      type: 'object',
      properties: {
        targetGpa: { type: 'number', description: 'Target GPA between 0.7 and 5.0.' },
        numTerms: { type: 'integer', description: 'Reach the target after this many terms (default 1).' },
        constraints: {
          type: 'array',
          description: 'New grade caps, e.g. the student says they cannot do better than C in Compilers.',
          items: {
            type: 'object',
            properties: {
              courseCode: { type: 'string' },
              bestPossibleGrade: { type: 'string', description: 'Letter (e.g. "C") or grade point (e.g. "3.0").' },
            },
            required: ['courseCode', 'bestPossibleGrade'],
          },
        },
      },
    },
    run: planMyGpa,
  },
});

export const OLLAMA_TOOL_DEFINITIONS = Object.entries(CHAT_TOOLS).map(([name, tool]) => ({
  type: 'function',
  function: { name, description: tool.description, parameters: tool.parameters },
}));

/** Runs a tool by name with arguments from the parser or the model. Unknown tools are refused. */
export async function runTool(ctx, name, args = {}) {
  const tool = CHAT_TOOLS[name];
  if (!tool) return { name, args, result: { error: `Unknown tool ${name}.` } };
  let safeArgs = args && typeof args === 'object' ? { ...args } : {};
  if (name === 'plan_gpa' && Array.isArray(safeArgs.constraints)) {
    const catalog = await ctx.catalog();
    safeArgs.constraints = safeArgs.constraints
      .map((c) => {
        const course = resolveCourseRef(String(c?.courseCode ?? ''), catalog);
        return course ? { courseCode: course.code, bestPossibleGrade: c.bestPossibleGrade } : null;
      })
      .filter(Boolean);
  }
  if (name === 'plan_gpa' && safeArgs.numTerms !== undefined) {
    const n = Number(safeArgs.numTerms);
    safeArgs.numTerms = Number.isInteger(n) ? n : undefined;
  }
  try {
    return { name, args: safeArgs, result: await tool.run(ctx, safeArgs) };
  } catch (error) {
    const message = error?.statusCode && error.statusCode < 500 ? error.message : 'That information is not available right now.';
    return { name, args: safeArgs, result: { error: error instanceof RangeError ? error.message : message } };
  }
}
