import { PLAN_SEASONS } from '../../constants/graduation.js';
import { curriculumSemester } from '../advisingOverviewService.js';
import { toCodeKey } from '../courseImportService.js';

const compactKey = (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase();
const isObjectIdLike = (value) => /^[0-9a-fA-F]{24}$/.test(String(value ?? ''));

export function offeringSeasonsForCourse(course) {
  const seasons = (course?.offeringSeasons ?? []).filter(Boolean);
  if (seasons.length > 0) return [...new Set(seasons)];
  if (course?.offeringSeason) return [course.offeringSeason];
  return [];
}

export function courseBelongsToMajor(course, major) {
  if (!major || String(major).toLowerCase() === 'all') return true;
  const target = String(major).trim().toLowerCase();
  const courseMajor = String(course?.major ?? '').trim().toLowerCase();
  if (!courseMajor || courseMajor === 'all' || courseMajor === 'met' || courseMajor === target) {
    return true;
  }
  return (course?.additionalCohorts || []).some(
    (cohort) => String(cohort?.major ?? '').trim().toLowerCase() === target,
  );
}

/**
 * Resolves a semester number for a course within a major.
 * Returns null for electives without a recommended semester.
 */
export function resolveCourseSemester(course, major) {
  if (!major || String(major).toLowerCase() === 'all') {
    return course?.recommendedSemester ?? null;
  }
  const sem = curriculumSemester(course, major);
  if (sem === 0 && course?.recommendedSemester == null) return null;
  return sem;
}

/**
 * Pure course-prerequisite graph builder (prerequisite -> course).
 * Detects missing prerequisite codes, code formatting drift, self-references, and cycles,
 * reporting them in `dataWarnings` instead of crashing.
 */
export function buildCourseGraphFromCourses(courses = [], major = null) {
  const dataWarnings = [];
  const majorCourses = (courses || []).filter((course) => courseBelongsToMajor(course, major));

  const byId = new Map();
  const byCodeKey = new Map();
  const byCompact = new Map();
  const globalById = new Map();
  const globalByCodeKey = new Map();
  const globalByCompact = new Map();

  for (const course of courses || []) {
    if (!course?.code) continue;
    if (course._id) globalById.set(String(course._id), course);
    globalByCodeKey.set(toCodeKey(course.code), course);
    globalByCompact.set(compactKey(course.code), course);
  }

  const nodes = [];
  const nodeByCode = new Map();

  for (const course of majorCourses) {
    if (!course?.code) continue;
    const node = {
      id: course._id ? String(course._id) : null,
      code: course.code,
      codeKey: course.codeKey || toCodeKey(course.code),
      name: course.name || course.code,
      creditHours: Number(course.creditHours) || 0,
      courseType: course.courseType || 'core',
      major: course.major || 'All',
      faculty: course.faculty || '',
      semester: resolveCourseSemester(course, major),
      additionalCohorts: course.additionalCohorts,
      offeringSeasons: offeringSeasonsForCourse(course),
      rawPrerequisites: [...(course.prerequisites || [])],
      prerequisites: [],
    };
    nodes.push(node);
    nodeByCode.set(node.code, node);
    if (node.id) byId.set(node.id, node);
    byCodeKey.set(node.codeKey, node);
    byCompact.set(compactKey(node.code), node);
  }

  const edges = [];
  const edgeSet = new Set();
  const prereqsOf = new Map(nodes.map((n) => [n.code, []]));
  const unlocksOf = new Map(nodes.map((n) => [n.code, []]));

  for (const node of nodes) {
    for (const rawRef of node.rawPrerequisites) {
      const refStr = String(rawRef ?? '').trim();
      if (!refStr) continue;

      let target = null;
      if (isObjectIdLike(refStr)) {
        target = byId.get(refStr) || null;
      } else {
        target = byCodeKey.get(toCodeKey(refStr)) || null;
        if (!target) {
          target = byCompact.get(compactKey(refStr)) || null;
          if (target) {
            dataWarnings.push({
              type: 'code_format_drift',
              courseCode: node.code,
              prerequisiteRef: refStr,
              resolvedCode: target.code,
              message: `${node.code} references "${refStr}" which normalized to "${target.code}".`,
            });
          }
        }
      }

      if (!target) {
        const existsGlobally = isObjectIdLike(refStr)
          ? globalById.get(refStr)
          : globalByCodeKey.get(toCodeKey(refStr)) || globalByCompact.get(compactKey(refStr));
        dataWarnings.push({
          type: 'missing_prerequisite',
          courseCode: node.code,
          prerequisiteRef: refStr,
          message: existsGlobally
            ? `${node.code} lists prerequisite ${existsGlobally.code}, which is not in the ${major || 'selected'} curriculum.`
            : `${node.code} lists unknown prerequisite "${refStr}".`,
        });
        continue;
      }

      if (target.code === node.code) {
        dataWarnings.push({
          type: 'self_prerequisite',
          courseCode: node.code,
          prerequisiteRef: refStr,
          message: `${node.code} lists itself as a prerequisite.`,
        });
        continue;
      }

      const key = `${target.code}->${node.code}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push({ from: target.code, to: node.code });
        prereqsOf.get(node.code).push(target.code);
        unlocksOf.get(target.code).push(node.code);
        node.prerequisites.push(target.code);
      }
    }
  }

  // Iterative 3-color DFS to detect cycles and identify safe back-edges.
  const color = new Map(nodes.map((n) => [n.code, 0])); // 0=unvisited, 1=visiting, 2=done
  const cycleEdges = new Set();

  for (const startNode of nodes) {
    if (color.get(startNode.code) !== 0) continue;
    const stack = [{ code: startNode.code, nextIdx: 0 }];
    const path = [startNode.code];
    color.set(startNode.code, 1);

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const neighbors = unlocksOf.get(top.code) || [];

      if (top.nextIdx >= neighbors.length) {
        color.set(top.code, 2);
        stack.pop();
        path.pop();
        continue;
      }

      const nextCode = neighbors[top.nextIdx];
      top.nextIdx += 1;

      const nextColor = color.get(nextCode);
      if (nextColor === 1) {
        const cycleStart = path.indexOf(nextCode);
        const cycle = cycleStart >= 0 ? [...path.slice(cycleStart), nextCode] : [top.code, nextCode];
        cycleEdges.add(`${top.code}->${nextCode}`);
        dataWarnings.push({
          type: 'cycle',
          courses: cycle,
          message: `Prerequisite cycle detected: ${cycle.join(' -> ')}.`,
        });
      } else if (nextColor === 0) {
        color.set(nextCode, 1);
        stack.push({ code: nextCode, nextIdx: 0 });
        path.push(nextCode);
      }
    }
  }

  return {
    major: major || 'All',
    nodes,
    edges,
    nodeByCode,
    byCodeKey,
    byCompact,
    prereqsOf,
    unlocksOf,
    cycleEdges,
    dataWarnings,
  };
}

/**
 * Returns direct (distance === 1) and transitive unlocks for a course code from a built graph.
 */
export function getUnlocksFromGraph(graph, courseCode) {
  const ref = String(courseCode ?? '').trim();
  const startNode =
    graph.nodeByCode.get(ref) ||
    graph.byCodeKey.get(toCodeKey(ref)) ||
    graph.byCompact.get(compactKey(ref)) ||
    null;

  if (!startNode) {
    return {
      courseCode: ref,
      found: false,
      direct: [],
      transitive: [],
      codes: [],
      dataWarnings: graph.dataWarnings,
    };
  }

  const distances = new Map();
  const queue = [{ code: startNode.code, distance: 0 }];
  const visited = new Set([startNode.code]);

  while (queue.length > 0) {
    const { code, distance } = queue.shift();
    for (const nextCode of graph.unlocksOf.get(code) || []) {
      if (graph.cycleEdges.has(`${code}->${nextCode}`)) continue;
      if (!visited.has(nextCode)) {
        visited.add(nextCode);
        distances.set(nextCode, distance + 1);
        queue.push({ code: nextCode, distance: distance + 1 });
      }
    }
  }

  const transitive = [...distances.entries()]
    .map(([code, distance]) => {
      const n = graph.nodeByCode.get(code);
      return {
        code: n.code,
        name: n.name,
        creditHours: n.creditHours,
        semester: n.semester,
        distance,
      };
    })
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        (a.semester ?? 99) - (b.semester ?? 99) ||
        a.code.localeCompare(b.code),
    );

  return {
    courseCode: startNode.code,
    found: true,
    direct: transitive.filter((item) => item.distance === 1),
    transitive,
    codes: transitive.map((item) => item.code),
    dataWarnings: graph.dataWarnings,
  };
}

function advanceTerm(startTerm, offset, seasonsOrder = PLAN_SEASONS) {
  const seasonList = [...seasonsOrder];
  const baseSeason = seasonList.includes(startTerm?.season) ? startTerm.season : seasonList[0];
  const startSeasonIndex = seasonList.indexOf(baseSeason);
  const startYearMatch = String(startTerm?.academicYear || '').match(/^(\d{4})/);
  const baseYear = startYearMatch ? Number(startYearMatch[1]) : new Date().getFullYear();

  const totalIndex = startSeasonIndex + offset;
  const yearBump = Math.floor(totalIndex / seasonList.length);
  const season = seasonList[((totalIndex % seasonList.length) + seasonList.length) % seasonList.length];
  const year = baseYear + yearBump;
  return {
    offset,
    season,
    academicYear: `${year}/${year + 1}`,
  };
}

function totalSeasonSlots(chain, graph, seasonsOrder) {
  return chain.reduce((sum, code) => {
    const seasons = graph.nodeByCode.get(code)?.offeringSeasons || [];
    const validCount = seasons.filter((s) => seasonsOrder.includes(s)).length;
    return sum + (validCount > 0 ? validCount : seasonsOrder.length);
  }, 0);
}

function isBetterCriticalChain(candOffset, candChain, bestOffset, bestChain, graph, seasonsOrder) {
  if (candOffset !== bestOffset) return candOffset > bestOffset;
  if (candChain.length !== bestChain.length) return candChain.length > bestChain.length;
  if (candChain.length === 0) return false;
  const candSlots = totalSeasonSlots(candChain, graph, seasonsOrder);
  const bestSlots = totalSeasonSlots(bestChain, graph, seasonsOrder);
  if (candSlots !== bestSlots) return candSlots < bestSlots;
  const candSem = graph.nodeByCode.get(candChain[candChain.length - 1])?.semester ?? -1;
  const bestSem = graph.nodeByCode.get(bestChain[bestChain.length - 1])?.semester ?? -1;
  if (candSem !== bestSem) return candSem > bestSem;
  return candChain.join('|') < bestChain.join('|');
}

/**
 * Computes the longest prerequisite chain of remaining courses and the minimum
 * number of terms required taking offering seasons into account.
 */
export function computeCriticalPath({
  graph,
  remainingCodes = [],
  inProgressCodes = [],
  startTerm = { season: 'Spring', academicYear: `${new Date().getFullYear()}/${new Date().getFullYear() + 1}` },
  seasonsOrder = PLAN_SEASONS,
}) {
  const resolveCode = (raw) => {
    const node =
      graph.nodeByCode.get(raw) ||
      graph.byCodeKey.get(toCodeKey(raw)) ||
      graph.byCompact.get(compactKey(raw));
    return node ? node.code : null;
  };

  const remainingSet = new Set(remainingCodes.map(resolveCode).filter(Boolean));
  const inProgressSet = new Set(inProgressCodes.map(resolveCode).filter(Boolean));

  if (remainingSet.size === 0) {
    return {
      chain: [],
      length: 0,
      minTermsRequired: 0,
      earliestGraduationTerm: null,
      termSchedule: [],
      warnings: [],
    };
  }

  // Build induced acyclic subgraph over remaining courses.
  const inDegree = new Map();
  const adj = new Map();
  const revAdj = new Map();

  for (const code of remainingSet) {
    inDegree.set(code, 0);
    adj.set(code, []);
    revAdj.set(code, []);
  }

  for (const edge of graph.edges) {
    if (!remainingSet.has(edge.from) || !remainingSet.has(edge.to)) continue;
    if (graph.cycleEdges.has(`${edge.from}->${edge.to}`)) continue;
    adj.get(edge.from).push(edge.to);
    revAdj.get(edge.to).push(edge.from);
    inDegree.set(edge.to, inDegree.get(edge.to) + 1);
  }

  // Kahn's topological sort
  const queue = [...remainingSet].filter((code) => inDegree.get(code) === 0).sort();
  const topo = [];
  while (queue.length > 0) {
    const u = queue.shift();
    topo.push(u);
    for (const v of adj.get(u)) {
      inDegree.set(v, inDegree.get(v) - 1);
      if (inDegree.get(v) === 0) queue.push(v);
    }
  }

  const termOffset = new Map();
  const bestChain = new Map();
  const warnings = [];

  for (const code of topo) {
    const node = graph.nodeByCode.get(code);
    const preds = revAdj.get(code);

    const hasInProgressPred = (graph.prereqsOf.get(code) || []).some((p) => inProgressSet.has(p));
    let minOffset = hasInProgressPred ? 1 : 0;
    let bestPredChain = [];
    for (const p of preds) {
      const candidateOffset = (termOffset.get(p) ?? 0) + 1;
      const pChain = bestChain.get(p) || [];
      if (isBetterCriticalChain(candidateOffset, pChain, minOffset, bestPredChain, graph, seasonsOrder)) {
        minOffset = candidateOffset;
        bestPredChain = pChain;
      }
    }

    // Align earliest term offset with a valid offering season for this course.
    const validSeasons = node.offeringSeasons.filter((s) => seasonsOrder.includes(s));
    let offset = minOffset;
    if (validSeasons.length > 0) {
      let guard = 0;
      while (guard < seasonsOrder.length * 2) {
        const candidateTerm = advanceTerm(startTerm, offset, seasonsOrder);
        if (validSeasons.includes(candidateTerm.season)) break;
        offset += 1;
        guard += 1;
      }
    } else if (node.offeringSeasons.length > 0) {
      warnings.push({
        type: 'unplaceable_season',
        courseCode: code,
        offeringSeasons: node.offeringSeasons,
        message: `${code} is only offered in [${node.offeringSeasons.join(', ')}] outside standard Winter/Spring/Summer terms.`,
      });
    }

    termOffset.set(code, offset);
    bestChain.set(code, [...bestPredChain, code]);
  }

  // Pick the course that determines the longest prerequisite/term chain.
  let maxOffset = -1;
  let criticalCourse = null;
  let longestChain = [];

  for (const code of topo) {
    const off = termOffset.get(code) ?? 0;
    const ch = bestChain.get(code) || [code];
    if (isBetterCriticalChain(off, ch, maxOffset, longestChain, graph, seasonsOrder)) {
      maxOffset = off;
      criticalCourse = code;
      longestChain = ch;
    }
  }

  const termSchedule = longestChain.map((code) => {
    const node = graph.nodeByCode.get(code);
    const t = advanceTerm(startTerm, termOffset.get(code) ?? 0, seasonsOrder);
    return {
      code,
      name: node?.name || code,
      creditHours: node?.creditHours || 0,
      season: t.season,
      academicYear: t.academicYear,
      termOffset: t.offset,
    };
  });

  const minTermsRequired = maxOffset >= 0 ? maxOffset + 1 : 0;
  const earliestGraduationTerm =
    maxOffset >= 0 ? advanceTerm(startTerm, maxOffset, seasonsOrder) : null;

  return {
    chain: longestChain,
    criticalCourse,
    length: longestChain.length,
    minTermsRequired,
    earliestGraduationTerm,
    termSchedule,
    warnings,
  };
}
