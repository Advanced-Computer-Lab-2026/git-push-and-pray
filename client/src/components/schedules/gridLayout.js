// Pure helpers for the calendar grid: time parsing, overlap/clash layout and the visible hour range.

export const DAY_ORDER = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

// "10:15", "9:05", "2:30 PM" -> minutes since midnight (NaN when unreadable).
export function toMinutes(value) {
  const match = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\s*$/i.exec(String(value ?? ''));
  if (!match) return Number.NaN;
  let hours = Number(match[1]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + Number(match[2]);
}

export const sessionType = (session) => String(session?.type ?? session?.componentType ?? '').toLowerCase();

export const overlaps = (a, b) => a.startMin < b.endMin && b.startMin < a.endMin;

/**
 * Lays out one day's sessions side by side. Returns { items, unplaced }:
 * items carry { startMin, endMin, col, cols, clashWith: [id...] }; sessions without readable times go to `unplaced`.
 * Overlapping sessions share a cluster and split the column width; `clashWith` lists everything they overlap.
 */
export function layoutDay(sessions) {
  const items = [];
  const unplaced = [];
  sessions.forEach((session, index) => {
    const startMin = toMinutes(session.startTime);
    let endMin = toMinutes(session.endTime);
    if (Number.isNaN(startMin)) {
      unplaced.push(session);
      return;
    }
    if (Number.isNaN(endMin) || endMin <= startMin) endMin = startMin + 30;
    items.push({ ...session, id: session.id ?? `s${index}`, startMin, endMin, col: 0, cols: 1, clashWith: [] });
  });
  items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  let cluster = [];
  let columnEnds = [];
  let clusterEnd = -1;
  const closeCluster = () => {
    cluster.forEach((item) => {
      item.cols = columnEnds.length || 1;
    });
    cluster = [];
    columnEnds = [];
  };
  items.forEach((item) => {
    if (cluster.length && item.startMin >= clusterEnd) closeCluster();
    let col = columnEnds.findIndex((end) => end <= item.startMin);
    if (col === -1) {
      col = columnEnds.length;
      columnEnds.push(item.endMin);
    } else {
      columnEnds[col] = item.endMin;
    }
    item.col = col;
    cluster.push(item);
    clusterEnd = cluster.length === 1 ? item.endMin : Math.max(clusterEnd, item.endMin);
  });
  closeCluster();

  items.forEach((item) => {
    item.clashWith = items.filter((other) => other !== item && overlaps(item, other)).map((other) => other.id);
  });
  return { items, unplaced };
}

// Visible hour window: at least 8:00-17:00, widened for early or late-evening sessions.
export function hourRange(allItems, { minStart = 8, minEnd = 17 } = {}) {
  if (!allItems.length) return { startHour: minStart, endHour: minEnd };
  const first = Math.min(...allItems.map((item) => item.startMin));
  const last = Math.max(...allItems.map((item) => item.endMin));
  return {
    startHour: Math.max(0, Math.min(minStart, Math.floor(first / 60))),
    endHour: Math.min(24, Math.max(minEnd, Math.ceil(last / 60))),
  };
}

export const formatHour = (hour) => `${String(hour % 24).padStart(2, '0')}:00`;

export const todayName = (date = new Date()) => date.toLocaleDateString('en-US', { weekday: 'long' });

// Normalise a list of day objects ({ day, dayOff, sessions }) into laid-out days plus the shared hour range.
export function buildWeek(days) {
  const laidOut = days.map((day) => {
    const { items, unplaced } = layoutDay(
      (day.sessions || []).map((session, index) => ({ ...session, id: `${day.day}-${index}`, day: day.day })),
    );
    return { ...day, items, unplaced };
  });
  const range = hourRange(laidOut.flatMap((day) => day.items));
  return { days: laidOut, ...range };
}

// Clash detection across a flat list of { day, startTime, endTime } (used by the slot picker).
export function slotsClash(a, b) {
  if (a.day !== b.day) return false;
  const first = { startMin: toMinutes(a.startTime), endMin: toMinutes(a.endTime) };
  const second = { startMin: toMinutes(b.startTime), endMin: toMinutes(b.endTime) };
  if ([first.startMin, first.endMin, second.startMin, second.endMin].some(Number.isNaN)) return false;
  return overlaps(first, second);
}
