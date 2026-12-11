import {
  buildCourseGraph,
  computeCourseStatusesFromData,
  computeCriticalPath,
  getStudentProgress,
  getUnlocksFromGraph,
  resolveRelevantTerm,
  resolveStudentProfile,
} from './academicProgress/index.js';

function shortenCourseName(name, maxLength = 26) {
  const clean = String(name ?? '').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function summarizeElectiveGroupStatus(items) {
  if (items.some((item) => item.status === 'completed')) return 'completed';
  if (items.some((item) => item.status === 'in_progress')) return 'in_progress';
  if (items.some((item) => item.status === 'failed')) return 'failed';
  if (items.some((item) => item.status === 'available')) return 'available';
  if (items.some((item) => item.status === 'locked')) return 'locked';
  return 'not_offered_this_season';
}

/**
 * Pure transformer that converts Phase 1 academicProgress outputs into the
 * Degree Roadmap Visualizer payload (`summary`, `nodes`, `edges`, `electiveSlots`, etc.).
 */
export function buildRoadmapPayload({
  progress,
  graph,
  statuses,
  criticalPathResult,
}) {
  const criticalSet = new Set(criticalPathResult?.chain || []);

  const nodes = statuses.courses.map((course) => {
    const unlockInfo = getUnlocksFromGraph(graph, course.code);
    const isPlaceholderElective = /xxxx/i.test(course.code);
    const completedEntry = progress.completedCourses.find((c) => c.code === course.code);

    return {
      courseId: course.courseId,
      code: course.code,
      name: isPlaceholderElective ? `Elective slot (${course.name})` : course.name,
      shortName: isPlaceholderElective ? 'Elective slot' : shortenCourseName(course.name),
      hours: course.creditHours,
      creditHours: course.creditHours,
      type: course.courseType,
      courseType: course.courseType,
      semester: course.semester,
      season: course.offeringSeasons?.length ? course.offeringSeasons.join(' / ') : 'Any season',
      offeringSeasons: course.offeringSeasons || [],
      status: course.status,
      grade: course.grade,
      gradePoint: completedEntry?.gradePoint ?? null,
      prerequisites: course.prerequisites || [],
      missingPrereqs: course.missingPrereqs || [],
      directUnlocks: unlockInfo.direct.map((item) => item.code),
      unlocks: unlockInfo.codes,
      onCriticalPath: criticalSet.has(course.code),
      eligibleThisSemester: Boolean(course.eligibleThisSemester),
      approvedRemoval: Boolean(course.approvedRemoval),
      isElectiveSlot: isPlaceholderElective || (course.courseType === 'elective' && course.semester == null),
    };
  });

  // Group unscheduled electives (`xxxx` or `courseType === 'elective'` without a semester)
  // as "Elective slot" nodes so the visual map remains compact and non-overlapping.
  const electivePool = nodes.filter((node) => node.isElectiveSlot);
  const electiveSlots = electivePool.length > 0
    ? [
        {
          id: 'ELECTIVE_SLOT',
          code: 'Elective slot',
          name: `${electivePool.length} Elective option${electivePool.length === 1 ? '' : 's'}`,
          shortName: 'Elective slot',
          hours: electivePool[0]?.hours || 4,
          type: 'elective',
          semester: null,
          status: summarizeElectiveGroupStatus(electivePool),
          options: electivePool.map((item) => ({
            code: item.code,
            name: item.name,
            hours: item.hours,
            status: item.status,
            grade: item.grade,
            season: item.season,
            missingPrereqs: item.missingPrereqs,
          })),
        },
      ]
    : [];

  const totalHours = progress.totalCurriculumHours || 0;
  const completedHours = progress.completedHours || 0;
  const remainingHours = Math.max(0, totalHours - completedHours);
  const percentProgress = totalHours > 0
    ? Math.min(100, Math.round((completedHours / totalHours) * 100))
    : 0;

  const dataWarnings = [
    ...(graph.dataWarnings || []),
    ...(criticalPathResult?.warnings || []),
  ];

  return {
    student: {
      ...progress.student,
      currentSemester: progress.currentSemester,
      gpa: progress.gpa,
      standing: progress.standing,
      isProbation: progress.isProbation,
      creditAllowance: progress.creditAllowance,
      completedHours,
      totalHours,
      remainingHours,
      percentProgress,
      completedCoursesCount: progress.completedCourses.length,
      inProgressCoursesCount: progress.inProgressCourses.length,
      failedCoursesCount: progress.failedCourses.length,
      unattendedCoursesCount: progress.unattendedCourses.length,
      remainingCoursesCount: progress.remainingCourses.length,
      degreeCompleted: progress.remainingCourses.length === 0,
    },
    term: statuses.term,
    nodes,
    edges: graph.edges || [],
    electiveSlots,
    criticalPath: {
      chain: criticalPathResult?.chain || [],
      length: criticalPathResult?.length || 0,
      minTermsRequired: criticalPathResult?.minTermsRequired || 0,
      termSchedule: criticalPathResult?.termSchedule || [],
    },
    earliestGraduationTerm: criticalPathResult?.earliestGraduationTerm || null,
    dataWarnings,
  };
}

/**
 * Loads and computes the complete Degree Roadmap for a student from Phase 1 services.
 */
export async function getRoadmapForStudent(studentId, { termId = null } = {}) {
  const [profile, progress, term] = await Promise.all([
    resolveStudentProfile(studentId),
    getStudentProgress(studentId),
    resolveRelevantTerm(termId),
  ]);

  const graph = await buildCourseGraph(profile.major);
  const statuses = computeCourseStatusesFromData({ graph, progress, profile, term });
  const criticalPathResult = computeCriticalPath({
    graph,
    remainingCodes: progress.remainingCourses.map((c) => c.code),
    inProgressCodes: progress.inProgressCourses.map((c) => c.code),
    startTerm: term,
  });

  return buildRoadmapPayload({
    progress,
    graph,
    statuses,
    criticalPathResult,
  });
}
