import { DAYS } from '../../utils/scheduleSchemas.js';

// Weekly free-time overlap for two students. Time is "minutes since the start of the
// GUC teaching week" (Saturday 00:00), so each day maps to a block of 1440 minutes.
const DAY_START = 8 * 60 + 15; // 08:15
const DAY_END = 18 * 60; // 18:00

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
const toClock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Busy intervals of a processed schedule's slots, as week-minute pairs. */
export function scheduleToIntervals(schedule) {
  const intervals = [];
  for (const course of schedule?.courses || []) {
    for (const slot of course.slots || []) {
      const day = DAYS.indexOf(slot.day);
      if (day < 0) continue;
      intervals.push([day * 1440 + toMinutes(slot.startTime), day * 1440 + toMinutes(slot.endTime)]);
    }
  }
  return intervals;
}

/**
 * Times when BOTH students are free. Both students' busy intervals are merged and sorted
 * once, then a single pass over the sorted list emits the gaps inside teaching hours.
 */
export function mutualFreeSlots(busyA, busyB, { minMinutes = 60 } = {}) {
  const busy = [...busyA, ...busyB].sort((a, b) => a[0] - b[0]);
  const free = [];
  let index = 0;

  for (let day = 0; day < DAYS.length; day += 1) {
    const open = day * 1440 + DAY_START;
    const close = day * 1440 + DAY_END;
    let cursor = open;

    // Busy intervals are sorted, so each one is looked at once across all days.
    while (index < busy.length && busy[index][0] < close) {
      const [start, end] = busy[index];
      if (end > cursor) {
        if (start - cursor >= minMinutes) free.push([cursor, Math.min(start, close)]);
        cursor = Math.max(cursor, end);
      }
      index += 1;
    }
    if (close - cursor >= minMinutes) free.push([cursor, close]);
  }

  return free.map(([start, end]) => ({
    day: DAYS[Math.floor(start / 1440)],
    start: toClock(start % 1440),
    end: toClock(end % 1440),
    minutes: end - start,
  }));
}
