import { ANALYTICS_CONFIG } from '../config/analyticsConfig.js';

/**
 * Extracts a normalized building code from a room/location string.
 * Examples: "C7.202" -> "C7", "H.MATH301.L1.1" -> "H", "B4-Lab2" -> "B4", "H12" -> "H12".
 */
export function extractBuildingFromRoom(room) {
  const clean = String(room || '').trim();
  if (!clean) return 'Unassigned';
  const dotOrDash = /^([A-Za-z0-9]+?)(?:[.\-:\s]|$)/.exec(clean);
  if (dotOrDash?.[1]) return dotOrDash[1].toUpperCase();
  return clean.toUpperCase();
}

/**
 * Classifies an offering slot group's seat fill rate using configurable thresholds.
 */
export function classifyFillRate(
  assigned,
  capacity,
  thresholds = ANALYTICS_CONFIG.fillRateThresholds,
) {
  const safeCap = Math.max(0, Number(capacity) || 0);
  const safeAssigned = Math.max(0, Number(assigned) || 0);
  const utilizationPercent =
    safeCap > 0 ? Math.min(100, Math.round((safeAssigned / safeCap) * 1000) / 10) : 0;

  if (safeCap <= 0 || utilizationPercent >= thresholds.fullPercent) {
    return { utilizationPercent: safeCap > 0 ? utilizationPercent : 100, status: 'full', statusLabel: 'Full' };
  }
  if (utilizationPercent >= thresholds.almostFullPercent) {
    return { utilizationPercent, status: 'almost_full', statusLabel: 'Almost full' };
  }
  if (utilizationPercent < thresholds.underusedPercent) {
    return { utilizationPercent, status: 'underused', statusLabel: 'Underused' };
  }
  return { utilizationPercent, status: 'balanced', statusLabel: 'Balanced' };
}

/**
 * Builds the Days × Time Blocks room utilization heatmap matrix from raw slot usage rows.
 */
export function buildRoomUtilizationHeatmap({
  slotRows = [],
  allRooms = [],
  days = ANALYTICS_CONFIG.days,
  standardBlocks = ANALYTICS_CONFIG.standardTimeBlocks,
  buildingFilter = '',
  roomFilter = '',
}) {
  const bFilter = String(buildingFilter || '').trim().toUpperCase();
  const rFilter = String(roomFilter || '').trim().toLowerCase();

  const matchingRooms = [...new Set(allRooms.map((r) => String(r || '').trim()).filter(Boolean))]
    .filter((room) => {
      if (bFilter && extractBuildingFromRoom(room) !== bFilter) return false;
      if (rFilter && room.toLowerCase() !== rFilter) return false;
      return true;
    })
    .sort((a, b) => a.localeCompare(b));

  const blockMap = new Map(standardBlocks.map((b) => [b.key, { ...b }]));
  for (const row of slotRows) {
    if (!row.startTime || !row.endTime) continue;
    const key = `${row.startTime}-${row.endTime}`;
    if (!blockMap.has(key)) {
      blockMap.set(key, {
        number: null,
        label: `${row.startTime}–${row.endTime}`,
        startTime: row.startTime,
        endTime: row.endTime,
        key,
      });
    }
  }

  const timeBlocks = [...blockMap.values()].sort(
    (a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime),
  );

  const dayList = [...days];
  if (slotRows.some((r) => r.day === 'Friday') && !dayList.includes('Friday')) {
    dayList.push('Friday');
  }

  const usedByCell = new Map();
  for (const row of slotRows) {
    const room = String(row.room || '').trim();
    if (!room) continue;
    if (bFilter && extractBuildingFromRoom(room) !== bFilter) continue;
    if (rFilter && room.toLowerCase() !== rFilter) continue;
    const cellKey = `${row.day}::${row.startTime}-${row.endTime}`;
    let entry = usedByCell.get(cellKey);
    if (!entry) {
      entry = { rooms: new Set(), classes: [] };
      usedByCell.set(cellKey, entry);
    }
    entry.rooms.add(room);
    entry.classes.push({
      courseCode: row.courseCode,
      componentType: row.componentType,
      groupNumber: row.groupNumber,
      room,
    });
  }

  const totalRoomsCount = matchingRooms.length;
  const cells = [];
  let sumPercent = 0;

  for (const day of dayList) {
    for (const block of timeBlocks) {
      const cellKey = `${day}::${block.key}`;
      const usage = usedByCell.get(cellKey);
      const roomsInUse = usage ? [...usage.rooms].sort() : [];
      const unusedRooms = matchingRooms.filter((r) => !usage?.rooms.has(r));
      const roomsInUseCount = roomsInUse.length;
      const utilizationPercent =
        totalRoomsCount > 0 ? Math.round((roomsInUseCount / totalRoomsCount) * 1000) / 10 : 0;
      sumPercent += utilizationPercent;

      cells.push({
        day,
        blockKey: block.key,
        blockLabel: block.label,
        startTime: block.startTime,
        endTime: block.endTime,
        roomsInUseCount,
        totalRoomsCount,
        utilizationPercent,
        roomsInUse,
        unusedRooms,
        classesCount: usage?.classes.length || 0,
      });
    }
  }

  const overallUtilizationPercent =
    cells.length > 0 ? Math.round((sumPercent / cells.length) * 10) / 10 : 0;

  return {
    days: dayList,
    timeBlocks,
    totalRoomsCount,
    rooms: matchingRooms,
    overallUtilizationPercent,
    cells,
  };
}

/**
 * Builds per-group and per-course fill-rate statistics.
 */
export function buildFillRateStats(
  slotRows = [],
  thresholds = ANALYTICS_CONFIG.fillRateThresholds,
) {
  const groups = slotRows.map((row) => {
    const capacity = Math.max(0, Number(row.capacity) || 0);
    const assigned = Math.max(0, Number(row.assigned) || 0);
    const remaining = Math.max(0, capacity - assigned);
    const classified = classifyFillRate(assigned, capacity, thresholds);

    return {
      offeringId: String(row.offeringId || ''),
      courseId: String(row.courseId || ''),
      courseCode: row.courseCode || '',
      courseName: row.courseName || row.courseCode || '',
      componentType: row.componentType,
      groupNumber: row.groupNumber || '',
      day: row.day,
      startTime: row.startTime,
      endTime: row.endTime,
      room: row.room || '',
      building: extractBuildingFromRoom(row.room),
      capacity,
      assigned,
      remaining,
      ...classified,
    };
  });

  const byCourseMap = new Map();
  for (const group of groups) {
    const key = group.courseCode || group.courseId;
    let bucket = byCourseMap.get(key);
    if (!bucket) {
      bucket = {
        courseId: group.courseId,
        courseCode: group.courseCode,
        courseName: group.courseName,
        totalCapacity: 0,
        totalAssigned: 0,
        groupCount: 0,
        fullGroups: 0,
        almostFullGroups: 0,
        underusedGroups: 0,
        balancedGroups: 0,
      };
      byCourseMap.set(key, bucket);
    }
    bucket.totalCapacity += group.capacity;
    bucket.totalAssigned += group.assigned;
    bucket.groupCount += 1;
    if (group.status === 'full') bucket.fullGroups += 1;
    else if (group.status === 'almost_full') bucket.almostFullGroups += 1;
    else if (group.status === 'underused') bucket.underusedGroups += 1;
    else bucket.balancedGroups += 1;
  }

  const courses = [...byCourseMap.values()]
    .map((c) => {
      const classified = classifyFillRate(c.totalAssigned, c.totalCapacity, thresholds);
      return {
        ...c,
        remaining: Math.max(0, c.totalCapacity - c.totalAssigned),
        ...classified,
      };
    })
    .sort((a, b) => b.utilizationPercent - a.utilizationPercent || a.courseCode.localeCompare(b.courseCode));

  return { groups, courses };
}

/**
 * Generates rule-based capacity, rebalancing, room, and hotspot recommendations with supporting numbers.
 */
export function buildRecommendations({
  demandSupply = [],
  fillRates = { groups: [] },
  heatmap = { cells: [], rooms: [] },
  hotspots = { mostRequestedFrom: [], mostRequestedReplacements: [] },
  config = ANALYTICS_CONFIG,
}) {
  const recommendations = [];
  const rules = config.recommendationRules;

  // 1. Demand vs Supply shortages
  for (const course of demandSupply) {
    if (!course.hasShortage) continue;
    const worstComp = [...(course.components || [])]
      .filter((c) => c.shortage > 0)
      .sort((a, b) => b.shortage - a.shortage)[0];
    if (!worstComp || worstComp.shortage < rules.minShortageGap) continue;

    recommendations.push({
      id: `shortage:${course.courseCode}:${worstComp.componentType}`,
      category: 'shortage',
      severity: worstComp.publishedSeats === 0 ? 'high' : 'medium',
      courseCode: course.courseCode,
      title: `Expand ${course.courseCode} (${worstComp.componentType}) seat capacity`,
      detail: `${course.courseName}: ${worstComp.demand} students need it (${course.forcedDemand} mandatory/failed, ${course.standardDemand} standard-path), ${worstComp.publishedSeats} ${worstComp.componentType} seats published (shortage of ${worstComp.shortage}) — open an extra group of ~${worstComp.shortage}.`,
      metrics: {
        demand: worstComp.demand,
        forcedDemand: course.forcedDemand,
        standardDemand: course.standardDemand,
        publishedSeats: worstComp.publishedSeats,
        shortage: worstComp.shortage,
        componentType: worstComp.componentType,
      },
    });
  }

  // 2. Group fill-rate imbalance (same course + componentType has a packed group and an underused group)
  const groupsByCourseComp = new Map();
  for (const g of fillRates.groups || []) {
    const key = `${g.courseCode}::${g.componentType}`;
    const arr = groupsByCourseComp.get(key) || [];
    arr.push(g);
    groupsByCourseComp.set(key, arr);
  }

  for (const [key, groupList] of groupsByCourseComp.entries()) {
    if (groupList.length < 2) continue;
    const sorted = [...groupList].sort((a, b) => b.utilizationPercent - a.utilizationPercent);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    if (
      highest.utilizationPercent >= rules.rebalanceHighPercent &&
      lowest.utilizationPercent < rules.rebalanceLowPercent &&
      highest.groupNumber !== lowest.groupNumber
    ) {
      const [courseCode, componentType] = key.split('::');
      const transferHint = Math.max(
        1,
        Math.min(
          lowest.remaining,
          Math.round((highest.assigned - lowest.assigned) / 2),
        ),
      );
      recommendations.push({
        id: `rebalance:${courseCode}:${componentType}`,
        category: 'rebalance',
        severity: 'medium',
        courseCode,
        title: `Rebalance ${courseCode} ${componentType} groups`,
        detail: `${courseCode} ${highest.groupNumber} is ${highest.utilizationPercent}% full (${highest.assigned}/${highest.capacity}) while ${lowest.groupNumber} is ${lowest.utilizationPercent}% full (${lowest.assigned}/${lowest.capacity}) — rebalance ~${transferHint} students or shift ${lowest.groupNumber}'s timing.`,
        metrics: {
          highGroup: highest.groupNumber,
          highUtilizationPercent: highest.utilizationPercent,
          highAssigned: highest.assigned,
          highCapacity: highest.capacity,
          lowGroup: lowest.groupNumber,
          lowUtilizationPercent: lowest.utilizationPercent,
          lowAssigned: lowest.assigned,
          lowCapacity: lowest.capacity,
        },
      });
    }
  }

  // 3. Unused rooms during specific day periods (highlight afternoon blocks like Thursday afternoons)
  if ((heatmap.rooms || []).length > 0 && (heatmap.cells || []).length > 0) {
    const cellsByDay = new Map();
    for (const cell of heatmap.cells) {
      const arr = cellsByDay.get(cell.day) || [];
      arr.push(cell);
      cellsByDay.set(cell.day, arr);
    }

    for (const [day, dayCells] of cellsByDay.entries()) {
      const afternoonCells = dayCells.filter((c) => rules.afternoonStartTimes.includes(c.startTime));
      if (afternoonCells.length === 0) continue;

      const completelyUnusedAfternoon = (heatmap.rooms || []).filter((room) =>
        afternoonCells.every((c) => !c.roomsInUse.includes(room)),
      );
      if (completelyUnusedAfternoon.length > 0) {
        const previewRooms = completelyUnusedAfternoon.slice(0, 4).join(', ');
        const extraCount = completelyUnusedAfternoon.length > 4 ? ` (+${completelyUnusedAfternoon.length - 4} more)` : '';
        recommendations.push({
          id: `unused-rooms:${day}:afternoon`,
          category: 'rooms',
          severity: 'low',
          title: `Use idle rooms on ${day} afternoons`,
          detail: `${completelyUnusedAfternoon.length} room(s) (${previewRooms}${extraCount}) have 0% utilization across ${day} afternoon blocks (${rules.afternoonStartTimes.join(' & ')}) — ideal for overflow groups or makeup sessions.`,
          metrics: {
            day,
            unusedRoomsCount: completelyUnusedAfternoon.length,
            totalRoomsCount: heatmap.rooms.length,
            rooms: completelyUnusedAfternoon,
          },
        });
      }
    }
  }

  // 4. Hotspot-driven slot capacity shift
  const topOut = hotspots.mostRequestedFrom?.[0];
  if (topOut && topOut.requestCount >= rules.minHotspotRequests) {
    const topTarget = (hotspots.mostRequestedReplacements || []).find(
      (r) => r.courseCode === topOut.courseCode && r.componentType === topOut.componentType,
    );
    const targetPhrase = topTarget
      ? ` while ${topTarget.groupNumber || topTarget.day} has ${topTarget.requestCount} replacement request(s)`
      : '';
    recommendations.push({
      id: `hotspot:${topOut.courseCode}:${topOut.componentType}:${topOut.groupNumber}`,
      category: 'hotspot',
      severity: topOut.requestCount >= 4 ? 'high' : 'medium',
      courseCode: topOut.courseCode,
      title: `Address slot-change hotspot in ${topOut.courseCode} ${topOut.componentType}`,
      detail: `${topOut.courseCode} ${topOut.componentType} ${topOut.groupNumber || ''} (${topOut.day} ${topOut.startTime}) drew ${topOut.requestCount} slot-change requests${targetPhrase} — consider shifting capacity or rescheduling that slot.`,
      metrics: {
        requestCount: topOut.requestCount,
        pendingCount: topOut.pendingCount,
        groupNumber: topOut.groupNumber,
        targetRequestCount: topTarget?.requestCount || 0,
      },
    });
  }

  const severityOrder = { high: 0, medium: 1, low: 2 };
  return recommendations.sort(
    (a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9),
  );
}
