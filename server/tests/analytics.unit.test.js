import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFillRateStats,
  buildRecommendations,
  buildRoomUtilizationHeatmap,
  classifyFillRate,
  extractBuildingFromRoom,
} from '../src/services/analyticsPure.js';
import { formatCsv } from '../src/utils/csv.js';

test('extractBuildingFromRoom parses GUC room codes consistently', () => {
  assert.equal(extractBuildingFromRoom('C7.202'), 'C7');
  assert.equal(extractBuildingFromRoom('H.MATH301.L1.1'), 'H');
  assert.equal(extractBuildingFromRoom('B4-Lab1'), 'B4');
  assert.equal(extractBuildingFromRoom(''), 'Unassigned');
});

test('classifyFillRate categorizes Full, Almost full (>=90%), Underused (<30%), and Balanced', () => {
  assert.deepEqual(classifyFillRate(60, 60), {
    utilizationPercent: 100,
    status: 'full',
    statusLabel: 'Full',
  });
  assert.deepEqual(classifyFillRate(54, 60), {
    utilizationPercent: 90,
    status: 'almost_full',
    statusLabel: 'Almost full',
  });
  assert.deepEqual(classifyFillRate(17, 60), {
    utilizationPercent: 28.3,
    status: 'underused',
    statusLabel: 'Underused',
  });
  assert.deepEqual(classifyFillRate(30, 60), {
    utilizationPercent: 50,
    status: 'balanced',
    statusLabel: 'Balanced',
  });
});

test('buildRoomUtilizationHeatmap calculates exact percentages and filters by building/room', () => {
  const slotRows = [
    { day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'C7.201', courseCode: 'CSEN 301', componentType: 'lecture', groupNumber: 'L1' },
    { day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'C7.202', courseCode: 'MATH 301', componentType: 'lecture', groupNumber: 'L1' },
    { day: 'Monday', startTime: '10:15', endTime: '11:45', room: 'H2', courseCode: 'ELCT 301', componentType: 'lecture', groupNumber: 'L1' },
  ];
  const allRooms = ['C7.201', 'C7.202', 'H2', 'H3'];

  const fullMap = buildRoomUtilizationHeatmap({ slotRows, allRooms });
  const satSlot1 = fullMap.cells.find((c) => c.day === 'Saturday' && c.startTime === '08:30');
  assert.equal(satSlot1.roomsInUseCount, 2);
  assert.equal(satSlot1.totalRoomsCount, 4);
  assert.equal(satSlot1.utilizationPercent, 50);

  const c7Only = buildRoomUtilizationHeatmap({ slotRows, allRooms, buildingFilter: 'c7' });
  assert.equal(c7Only.totalRoomsCount, 2);
  const satC7 = c7Only.cells.find((c) => c.day === 'Saturday' && c.startTime === '08:30');
  assert.equal(satC7.utilizationPercent, 100);
});

test('buildFillRateStats and buildRecommendations produce supporting numbers for shortages, imbalances, and idle rooms', () => {
  const fillRates = buildFillRateStats([
    { offeringId: 'o1', courseId: 'c1', courseCode: 'CSEN 301', courseName: 'Data Structures', componentType: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'C7.201', capacity: 60, assigned: 59 },
    { offeringId: 'o1', courseId: 'c1', courseCode: 'CSEN 301', courseName: 'Data Structures', componentType: 'tutorial', groupNumber: 'T2', day: 'Thursday', startTime: '10:15', endTime: '11:45', room: 'C7.201', capacity: 60, assigned: 12 },
  ]);

  assert.equal(fillRates.groups[0].status, 'almost_full');
  assert.equal(fillRates.groups[1].status, 'underused');

  const heatmap = buildRoomUtilizationHeatmap({
    slotRows: [
      { day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'C7.201', courseCode: 'CSEN 301', componentType: 'tutorial', groupNumber: 'T1' },
    ],
    allRooms: ['C7.201', 'H9'],
  });

  const demandSupply = [
    {
      courseCode: 'CSEN 301',
      courseName: 'Data Structures',
      forcedDemand: 40,
      standardDemand: 100,
      hasShortage: true,
      components: [{ componentType: 'lecture', demand: 140, publishedSeats: 90, shortage: 50 }],
    },
  ];

  const hotspots = {
    mostRequestedFrom: [
      { courseCode: 'CSEN 301', componentType: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '08:30', requestCount: 5, pendingCount: 4 },
    ],
    mostRequestedReplacements: [
      { courseCode: 'CSEN 301', componentType: 'tutorial', groupNumber: 'T3', day: 'Monday', requestCount: 3 },
    ],
  };

  const recs = buildRecommendations({ demandSupply, fillRates, heatmap, hotspots });
  assert.ok(recs.some((r) => r.category === 'shortage' && r.detail.includes('140') && r.detail.includes('90') && r.detail.includes('50')));
  assert.ok(recs.some((r) => r.category === 'rebalance' && r.detail.includes('98.3%') && r.detail.includes('20%')));
  assert.ok(recs.some((r) => r.category === 'rooms' && r.detail.includes('Thursday') && r.detail.includes('H9')));
  assert.ok(recs.some((r) => r.category === 'hotspot' && r.detail.includes('5')));
});

test('formatCsv protects against spreadsheet formulas and preserves UTF-8 BOM', () => {
  const csv = formatCsv({
    headers: ['Course', 'Notes'],
    rows: [['CSEN 301', '=SUM(A1:A2)']],
  });
  assert.ok(csv.startsWith('\uFEFF"Course","Notes"\r\n'));
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
});
