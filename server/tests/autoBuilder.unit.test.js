import test from 'node:test';
import assert from 'node:assert/strict';
import { slotsClash, solveAutoSchedule } from '../src/services/autoBuilderAlgorithm.js';

const baseComponents = [
  {
    offeringId: 'off1',
    courseCode: 'CSEN 301',
    courseName: 'Data Structures',
    componentType: 'lecture',
    candidates: [
      { slotId: 's1a', day: 'Saturday', startTime: '08:30', endTime: '10:00', groupNumber: 'L1', remaining: 10 },
      { slotId: 's1b', day: 'Sunday', startTime: '10:15', endTime: '11:45', groupNumber: 'L2', remaining: 10 },
    ],
  },
  {
    offeringId: 'off1',
    courseCode: 'CSEN 301',
    courseName: 'Data Structures',
    componentType: 'tutorial',
    candidates: [
      { slotId: 's1t1', day: 'Sunday', startTime: '10:15', endTime: '11:45', groupNumber: 'T1', remaining: 10 },
      { slotId: 's1t2', day: 'Monday', startTime: '12:00', endTime: '13:30', groupNumber: 'T2', remaining: 10 },
    ],
  },
  {
    offeringId: 'off2',
    courseCode: 'CSEN 501',
    courseName: 'Databases',
    componentType: 'lecture',
    candidates: [
      { slotId: 's2a', day: 'Sunday', startTime: '10:15', endTime: '11:45', groupNumber: 'L1', remaining: 10 },
      { slotId: 's2b', day: 'Monday', startTime: '10:15', endTime: '11:45', groupNumber: 'L2', remaining: 10 },
    ],
  },
];

test('solveAutoSchedule finds clash-free schedule and different preference sets change the result', () => {
  const preferSaturdayOff = [
    { priority: 1, desiredDaysOff: ['Saturday'], avoidedDays: [], avoidedTimeRanges: [], preferredDays: [], preferredTimeRanges: [], preferredGroups: [] },
    { priority: 2, avoidedDays: [], avoidedTimeRanges: [{ start: '08:30', end: '10:00' }], preferredDays: [], preferredTimeRanges: [], preferredGroups: [] },
  ];

  const first = solveAutoSchedule({ components: baseComponents, preferences: preferSaturdayOff });
  assert.equal(first.complete, true);
  assert.equal(first.slots.length, 3);
  assert.equal(first.slots.some((s) => s.day === 'Saturday'), false);
  // Verify zero timetable clashes
  for (let i = 0; i < first.slots.length; i += 1) {
    for (let j = i + 1; j < first.slots.length; j += 1) {
      assert.equal(slotsClash(first.slots[i], first.slots[j]), false);
    }
  }

  // Opposite preference: want Monday off and prefer Group L1 on Saturday!
  const preferMondayOff = [
    { priority: 1, desiredDaysOff: ['Monday'], avoidedDays: [], avoidedTimeRanges: [], preferredDays: [], preferredTimeRanges: [], preferredGroups: [] },
    { priority: 2, desiredDaysOff: [], avoidedDays: [], avoidedTimeRanges: [], preferredDays: ['Saturday'], preferredTimeRanges: [], preferredGroups: ['L1'] },
  ];

  const second = solveAutoSchedule({ components: baseComponents, preferences: preferMondayOff });
  assert.equal(second.complete, true);
  assert.equal(second.slots.some((s) => s.day === 'Saturday'), true);
  assert.notEqual(first.signature, second.signature);
});

test('solveAutoSchedule skips full slots, supports regenerate exclusion, and reports conflict reasons on failure', () => {
  const withFullSlot = [
    {
      offeringId: 'off1',
      courseCode: 'CSEN 301',
      courseName: 'Data Structures',
      componentType: 'lecture',
      candidates: [
        { slotId: 'full1', day: 'Sunday', startTime: '10:15', endTime: '11:45', groupNumber: 'L1', remaining: 0 },
        { slotId: 'open1', day: 'Tuesday', startTime: '10:15', endTime: '11:45', groupNumber: 'L2', remaining: 5 },
      ],
    },
    {
      offeringId: 'off2',
      courseCode: 'CSEN 501',
      courseName: 'Databases',
      componentType: 'lecture',
      candidates: [
        { slotId: 'c1', day: 'Tuesday', startTime: '10:15', endTime: '11:45', groupNumber: 'L1', remaining: 5 },
      ],
    },
  ];

  // Must NEVER pick 'full1' (remaining: 0), so 'open1' and 'c1' clash on Tuesday -> returns partial + clear reason.
  const impossible = solveAutoSchedule({ components: withFullSlot, preferences: [] });
  assert.equal(impossible.complete, false);
  assert.equal(impossible.slots.some((s) => s.slotId === 'full1'), false);
  assert.ok(impossible.warnings.some((w) => w.includes('clashes with')));

  // Regenerate exclusion avoids repeating prior solution
  const sol1 = solveAutoSchedule({ components: baseComponents, preferences: [] });
  const sol2 = solveAutoSchedule({
    components: baseComponents,
    preferences: [],
    excludedSignatures: [sol1.signature],
    randomizeTieBreaks: true,
  });
  assert.equal(sol2.complete, true);
  assert.notEqual(sol1.signature, sol2.signature);
});
