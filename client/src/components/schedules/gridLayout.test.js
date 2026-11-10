import { describe, expect, it } from 'vitest';
import { buildWeek, hourRange, layoutDay, slotsClash, toMinutes } from './gridLayout';

describe('scheduleGrid helpers', () => {
  it('parses 24h and 12h times and rejects junk', () => {
    expect(toMinutes('10:15')).toBe(615);
    expect(toMinutes('2:30 PM')).toBe(870);
    expect(toMinutes('12:00 AM')).toBe(0);
    expect(toMinutes('soon')).toBeNaN();
  });

  it('places non-overlapping sessions in one full-width column', () => {
    const { items } = layoutDay([
      { courseCode: 'A', startTime: '08:30', endTime: '10:00' },
      { courseCode: 'B', startTime: '10:00', endTime: '11:30' },
    ]);
    expect(items.map((item) => [item.col, item.cols])).toEqual([[0, 1], [0, 1]]);
    expect(items.every((item) => item.clashWith.length === 0)).toBe(true);
  });

  it('splits overlapping sessions side by side and records the clash', () => {
    const { items } = layoutDay([
      { courseCode: 'A', startTime: '10:00', endTime: '11:30' },
      { courseCode: 'B', startTime: '11:00', endTime: '12:30' },
      { courseCode: 'C', startTime: '13:00', endTime: '14:00' },
    ]);
    const [a, b, c] = items;
    expect([a.cols, b.cols, c.cols]).toEqual([2, 2, 1]);
    expect(a.col).not.toBe(b.col);
    expect(a.clashWith).toEqual([b.id]);
    expect(c.clashWith).toEqual([]);
  });

  it('keeps sessions with unreadable times out of the grid', () => {
    const { items, unplaced } = layoutDay([{ courseCode: 'A', startTime: 'TBA', endTime: 'TBA' }]);
    expect(items).toHaveLength(0);
    expect(unplaced).toHaveLength(1);
  });

  it('widens the hour range for late-evening sessions and defaults when empty', () => {
    expect(hourRange([])).toEqual({ startHour: 8, endHour: 17 });
    const week = buildWeek([{ day: 'Sunday', sessions: [{ startTime: '18:30', endTime: '20:15' }] }]);
    expect(week.endHour).toBe(21);
    expect(week.startHour).toBe(8);
  });

  it('detects clashes between flat slots on the same day only', () => {
    const slot = { day: 'Sunday', startTime: '10:00', endTime: '11:00' };
    expect(slotsClash(slot, { day: 'Sunday', startTime: '10:30', endTime: '12:00' })).toBe(true);
    expect(slotsClash(slot, { day: 'Monday', startTime: '10:30', endTime: '12:00' })).toBe(false);
    expect(slotsClash(slot, { day: 'Sunday', startTime: '11:00', endTime: '12:00' })).toBe(false);
  });
});
