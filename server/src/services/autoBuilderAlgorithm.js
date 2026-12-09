const DAY_ORDER = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export function toMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? '').trim());
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function slotsClash(a, b) {
  if (!a || !b || a.day !== b.day) return false;
  const aStart = toMinutes(a.startTime);
  const aEnd = toMinutes(a.endTime);
  const bStart = toMinutes(b.startTime);
  const bEnd = toMinutes(b.endTime);
  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) return false;
  return aStart < bEnd && bStart < aEnd;
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function normalizeGroupToken(value) {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function slotMatchesGroup(slotGroup, preferredLabel) {
  const g = normalizeGroupToken(slotGroup);
  const p = normalizeGroupToken(preferredLabel);
  if (!g || !p) return false;
  if (g === p) return true;
  // Match numeric group labels like "1" or "Group 1" against "L1", "T1", "Lab1"
  const pDigits = p.replace(/^(GROUP|GRP|G|L|T|LAB)+/, '');
  const gDigits = g.replace(/^(GROUP|GRP|G|L|T|LAB)+/, '');
  return Boolean(pDigits && gDigits && pDigits === gDigits);
}

/**
 * Evaluates a set of chosen slots against priority-ranked student preferences
 * plus soft timetable quality tie-breakers (fewer gaps, fewer campus days, balanced load).
 */
export function scoreScheduleProposal(chosenSlots = [], preferences = []) {
  const sortedPrefs = [...(preferences || [])].sort(
    (a, b) => (Number(a.priority) || 1) - (Number(b.priority) || 1),
  );

  const daysUsed = new Set(chosenSlots.map((s) => s.day));
  const preferenceResults = [];
  let maxPrefWeight = 0;
  let earnedPrefWeight = 0;

  for (const pref of sortedPrefs) {
    const priority = Number(pref.priority) || 1;
    const weight = Math.max(2, Math.round(24 / priority));

    // 1. Desired days off
    for (const dayOff of pref.desiredDaysOff || []) {
      const target = String(dayOff).trim();
      if (!target) continue;
      maxPrefWeight += weight;
      const onDay = chosenSlots.filter((s) => s.day.toLowerCase() === target.toLowerCase());
      const status = onDay.length === 0 ? 'satisfied' : 'not_satisfied';
      if (status === 'satisfied') earnedPrefWeight += weight;
      preferenceResults.push({
        priority,
        type: 'day_off',
        label: `Day off: ${target}`,
        status,
        detail: onDay.length === 0 ? `${target} is completely free.` : `${onDay.length} class(es) placed on ${target}.`,
      });
    }

    // 2. Avoided days / time ranges
    const avoidedDays = pref.avoidedDays || [];
    const avoidedRanges = pref.avoidedTimeRanges || [];
    if (avoidedDays.length > 0 || avoidedRanges.length > 0) {
      maxPrefWeight += weight;
      let violations = 0;
      for (const slot of chosenSlots) {
        const sStart = toMinutes(slot.startTime);
        const sEnd = toMinutes(slot.endTime);
        const dayMatch = avoidedDays.length === 0 ||
          avoidedDays.some((d) => String(d).toLowerCase() === slot.day.toLowerCase());
        const timeMatch = avoidedRanges.length === 0 ||
          avoidedRanges.some((r) => rangesOverlap(sStart, sEnd, toMinutes(r.start), toMinutes(r.end)));
        if (dayMatch && timeMatch) violations += 1;
      }
      const status = violations === 0 ? 'satisfied' : violations === 1 ? 'partly' : 'not_satisfied';
      if (status === 'satisfied') earnedPrefWeight += weight;
      else if (status === 'partly') earnedPrefWeight += weight * 0.4;

      const dayText = avoidedDays.length ? avoidedDays.join(', ') : 'any day';
      const timeText = avoidedRanges.length
        ? avoidedRanges.map((r) => `${r.start}–${r.end}`).join(', ')
        : 'all day';
      preferenceResults.push({
        priority,
        type: 'avoid',
        label: `Avoid ${dayText} (${timeText})`,
        status,
        detail: violations === 0 ? 'No classes in avoided times.' : `${violations} class(es) fall in avoided time/day.`,
      });
    }

    // 3. Preferred days / time ranges
    const prefDays = pref.preferredDays || [];
    const prefRanges = pref.preferredTimeRanges || [];
    if (prefDays.length > 0 || prefRanges.length > 0) {
      maxPrefWeight += weight;
      const matches = chosenSlots.filter((slot) => {
        const sStart = toMinutes(slot.startTime);
        const sEnd = toMinutes(slot.endTime);
        const dayOk = prefDays.length === 0 ||
          prefDays.some((d) => String(d).toLowerCase() === slot.day.toLowerCase());
        const timeOk = prefRanges.length === 0 ||
          prefRanges.some((r) => rangesOverlap(sStart, sEnd, toMinutes(r.start), toMinutes(r.end)));
        return dayOk && timeOk;
      }).length;
      const ratio = chosenSlots.length > 0 ? matches / chosenSlots.length : 0;
      const status = ratio >= 0.75 ? 'satisfied' : matches > 0 ? 'partly' : 'not_satisfied';
      earnedPrefWeight += weight * ratio;
      preferenceResults.push({
        priority,
        type: 'prefer_time',
        label: `Prefer ${prefDays.join(', ') || 'flexible days'} (${prefRanges.map((r) => `${r.start}–${r.end}`).join(', ') || 'any time'})`,
        status,
        detail: `${matches} of ${chosenSlots.length} session(s) match.`,
      });
    }

    // 4. Preferred groups
    if ((pref.preferredGroups || []).length > 0) {
      maxPrefWeight += weight;
      const matches = chosenSlots.filter((slot) =>
        pref.preferredGroups.some((label) => slotMatchesGroup(slot.groupNumber, label)),
      ).length;
      const ratio = chosenSlots.length > 0 ? matches / chosenSlots.length : 0;
      const status = ratio >= 0.75 ? 'satisfied' : matches > 0 ? 'partly' : 'not_satisfied';
      earnedPrefWeight += weight * ratio;
      preferenceResults.push({
        priority,
        type: 'prefer_group',
        label: `Preferred groups: ${pref.preferredGroups.join(', ')}`,
        status,
        detail: `${matches} of ${chosenSlots.length} session(s) in preferred group.`,
      });
    }
  }

  // Soft quality tie-breakers: gaps between classes, days on campus, unbalanced daily load.
  let totalGapMinutes = 0;
  let dailyLoadPenalty = 0;
  for (const day of DAY_ORDER) {
    const daySlots = chosenSlots
      .filter((s) => s.day === day)
      .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    if (daySlots.length === 0) continue;
    if (daySlots.length > 3) dailyLoadPenalty += (daySlots.length - 3) * 2;
    for (let i = 1; i < daySlots.length; i += 1) {
      const prevEnd = toMinutes(daySlots[i - 1].endTime);
      const nextStart = toMinutes(daySlots[i].startTime);
      const gap = Math.max(0, nextStart - prevEnd - 15); // 15-min standard GUC break
      totalGapMinutes += gap;
    }
  }

  const gapPenalty = totalGapMinutes / 45;
  const campusDaysPenalty = daysUsed.size * 1.25;
  const softQualityBonus = Math.max(0, 15 - gapPenalty - campusDaysPenalty - dailyLoadPenalty);

  const matchScore = maxPrefWeight > 0
    ? Math.min(100, Math.max(0, Math.round((earnedPrefWeight / maxPrefWeight) * 90 + (softQualityBonus / 15) * 10)))
    : Math.min(100, Math.max(50, Math.round(70 + softQualityBonus * 2)));

  const objectiveScore = earnedPrefWeight * 100 + softQualityBonus;

  return {
    matchScore,
    objectiveScore,
    preferenceResults,
    metrics: {
      daysOnCampus: daysUsed.size,
      totalGapMinutes,
      daysOff: DAY_ORDER.filter((d) => !daysUsed.has(d)),
    },
  };
}

function signatureOf(slots) {
  return [...slots]
    .map((s) => `${s.offeringId}:${s.slotId}`)
    .sort()
    .join('|');
}

/**
 * Deterministic backtracking solver with MRV ordering (fewest candidate slots first),
 * clash pruning, time/node budgets, alternative regeneration via `excludedSignatures`,
 * and partial fallback diagnostics if no complete clash-free assignment exists.
 */
export function solveAutoSchedule({
  components = [],
  preferences = [],
  excludedSignatures = [],
  randomizeTieBreaks = false,
  timeLimitMs = 2000,
  nodeLimit = 50000,
}) {
  const excludedSet = new Set(excludedSignatures);
  const startTime = Date.now();
  let nodesVisited = 0;
  let timedOut = false;

  const unavailableComponents = [];
  const solvable = [];

  for (const comp of components) {
    const candidates = (comp.candidates || []).filter((c) => Number(c.remaining) > 0);
    if (candidates.length === 0) {
      unavailableComponents.push({
        courseCode: comp.courseCode,
        componentType: comp.componentType,
        reason: `${comp.courseCode} ${comp.componentType} has no available slot with remaining capacity.`,
      });
    } else {
      // Pre-rank candidates individually so best preference matches are explored first.
      const rankedCandidates = candidates
        .map((c, idx) => ({
          slot: { ...c, offeringId: comp.offeringId, courseCode: comp.courseCode, courseName: comp.courseName, componentType: comp.componentType },
          singleScore: scoreScheduleProposal(
            [{ ...c, offeringId: comp.offeringId, courseCode: comp.courseCode, componentType: comp.componentType }],
            preferences,
          ).objectiveScore,
          tieKey: randomizeTieBreaks ? ((idx * 37 + excludedSet.size * 13) % 97) : idx,
        }))
        .sort((a, b) => b.singleScore - a.singleScore || a.tieKey - b.tieKey)
        .map((item) => item.slot);

      solvable.push({ ...comp, candidates: rankedCandidates });
    }
  }

  // Order by fewest candidates first (MRV heuristic) for fast pruning.
  solvable.sort((a, b) => a.candidates.length - b.candidates.length || a.courseCode.localeCompare(b.courseCode));

  let bestComplete = null;
  let bestCompleteObj = -Infinity;
  let bestPartial = [];
  const partialBlockReasons = new Map();

  const chosen = [];

  function backtrack(depth) {
    if (timedOut) return;
    nodesVisited += 1;
    if (nodesVisited > nodeLimit || (nodesVisited % 256 === 0 && Date.now() - startTime > timeLimitMs)) {
      timedOut = true;
      return;
    }

    if (chosen.length > bestPartial.length) {
      bestPartial = [...chosen];
    }

    if (depth === solvable.length) {
      const sig = signatureOf(chosen);
      if (excludedSet.has(sig)) return;
      const evalResult = scoreScheduleProposal(chosen, preferences);
      if (evalResult.objectiveScore > bestCompleteObj) {
        bestCompleteObj = evalResult.objectiveScore;
        bestComplete = {
          slots: [...chosen],
          signature: sig,
          ...evalResult,
        };
      }
      return;
    }

    const comp = solvable[depth];
    let triedAny = false;
    for (const candidate of comp.candidates) {
      const clashing = chosen.find((existing) => slotsClash(existing, candidate));
      if (clashing) {
        const key = `${comp.courseCode} ${comp.componentType}`;
        if (!partialBlockReasons.has(key)) {
          partialBlockReasons.set(
            key,
            `${comp.courseCode} ${comp.componentType} clashes with ${clashing.courseCode} ${clashing.componentType} (${clashing.day} ${clashing.startTime}–${clashing.endTime}).`,
          );
        }
        continue;
      }

      triedAny = true;
      chosen.push(candidate);
      backtrack(depth + 1);
      chosen.pop();
    }

    if (!triedAny && chosen.length >= bestPartial.length) {
      bestPartial = [...chosen];
    }
  }

  if (unavailableComponents.length === 0 && solvable.length > 0) {
    backtrack(0);
  } else if (solvable.length > 0) {
    // Still build best partial assignment over remaining solvable components.
    backtrack(0);
  }

  if (bestComplete && unavailableComponents.length === 0) {
    return {
      complete: true,
      timedOut,
      nodesVisited,
      slots: bestComplete.slots,
      signature: bestComplete.signature,
      matchScore: bestComplete.matchScore,
      preferenceResults: bestComplete.preferenceResults,
      metrics: bestComplete.metrics,
      warnings: [],
    };
  }

  const partialSlots = bestComplete ? bestComplete.slots : bestPartial;
  const partialEval = scoreScheduleProposal(partialSlots, preferences);
  const warnings = [
    ...unavailableComponents.map((u) => u.reason),
    ...partialBlockReasons.values(),
  ];
  if (warnings.length === 0 && excludedSet.size > 0) {
    warnings.push('No alternative clash-free assignment differs from previously generated proposals.');
  }

  return {
    complete: false,
    timedOut,
    nodesVisited,
    slots: partialSlots,
    signature: signatureOf(partialSlots),
    matchScore: partialEval.matchScore,
    preferenceResults: partialEval.preferenceResults,
    metrics: partialEval.metrics,
    warnings: [...new Set(warnings)],
  };
}
