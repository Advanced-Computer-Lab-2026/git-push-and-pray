export const GUC_STANDARD_SLOTS = [
  ['08:30', '10:00'],
  ['10:15', '11:45'],
  ['12:00', '13:30'],
  ['13:45', '15:15'],
  ['15:45', '17:15'],
].map(([startTime, endTime], index) => ({
  number: index + 1,
  label: `Slot ${index + 1} (${startTime} – ${endTime})`,
  startTime,
  endTime,
}));

export const slotKey = ({ startTime, endTime }) => `${startTime}-${endTime}`;

export function buildTimetable(week) {
  const slotsByTime = new Map(GUC_STANDARD_SLOTS.map(slot => [slotKey(slot), slot]));
  const days = week.map(({ day, sessions }) => {
    const sessionsBySlot = new Map();
    for (const session of sessions) {
      const key = slotKey(session);
      if (!slotsByTime.has(key)) {
        slotsByTime.set(key, { startTime: session.startTime, endTime: session.endTime });
      }
      const matching = sessionsBySlot.get(key);
      if (matching) matching.push(session);
      else sessionsBySlot.set(key, [session]);
    }
    return { day, sessions, sessionsBySlot, dayOff: sessions.length === 0 };
  });
  const slots = [...slotsByTime.values()].sort((a, b) =>
    a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  return { days, slots };
}

export function isFreeSlot(slot, sessions) {
  return sessions.length > 0 && sessions.every(session =>
    session.endTime <= slot.startTime || session.startTime >= slot.endTime);
}
