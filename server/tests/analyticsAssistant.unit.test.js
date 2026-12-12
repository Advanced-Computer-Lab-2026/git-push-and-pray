import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  answerAnalyticsWithLlm,
  buildAnalyticsFallback,
  compactAnalyticsAssistantData,
  isAnalyticsAnswerGrounded,
  parseAnalyticsQuestion,
} from '../src/services/analyticsAssistantService.js';
import { setLlmTransport, setLocalLlmTransport } from '../src/services/llm/jsonLlm.js';

const originalProvider = process.env.LLM_PROVIDER;
afterEach(() => {
  setLlmTransport();
  setLocalLlmTransport();
  if (originalProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = originalProvider;
});

const views = {
  summary: {
    term: { season: 'Spring', academicYear: '2026/2027', status: 'Active' },
    empty: false,
    totalPublishedSeats: 200,
    totalAssignedSeats: 150,
    overallSeatUtilizationPercent: 75,
    roomUtilizationPercent: 50,
    totalRoomsCount: 8,
    totalGroups: 3,
    fullGroupsCount: 1,
    almostFullGroupsCount: 1,
    underusedGroupsCount: 0,
    shortageCoursesCount: 1,
    totalSeatShortage: 12,
    hotspotsCount: 4,
  },
  demandSupply: {
    shortageCoursesCount: 1,
    totalSeatShortage: 12,
    courses: [{
      courseCode: 'CSEN 301',
      courseName: 'Data Structures',
      totalDemand: 72,
      forcedDemand: 2,
      standardDemand: 70,
      maxShortage: 12,
      studentId: 'private-value',
      components: [{ componentType: 'lecture', demand: 72, publishedSeats: 60, assignedSeats: 58, shortage: 12, hasShortage: true }],
    }],
  },
  fillRates: {
    courses: [{ courseCode: 'CSEN 301', courseName: 'Data Structures', totalCapacity: 60, totalAssigned: 58, groupCount: 1, remaining: 2, utilizationPercent: 96.7, status: 'almost_full' }],
    groups: [{ offeringId: 'o1', courseCode: 'CSEN 301', courseName: 'Data Structures', componentType: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00', room: 'C7.201', building: 'C7', capacity: 60, assigned: 58, remaining: 2, utilizationPercent: 96.7, status: 'almost_full' }],
  },
  utilization: {
    overallUtilizationPercent: 50,
    totalRoomsCount: 8,
    cells: [{ day: 'Saturday', startTime: '08:30', endTime: '10:00', roomsInUseCount: 4, totalRoomsCount: 8, utilizationPercent: 50, roomsInUse: ['C7.201'] }],
  },
  hotspots: {
    totalRequests: 4,
    mostRequestedFrom: [{ courseCode: 'CSEN 301', componentType: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', requestCount: 4 }],
    mostRequestedReplacements: [],
  },
  recommendations: {
    recommendations: [{ category: 'shortage', severity: 'high', title: 'Expand CSEN 301 lecture capacity', detail: 'Add seats to the lecture.', metrics: { shortage: 12 } }],
  },
};

test('parses analytics filters and an explicit academic term from a natural-language question', () => {
  assert.deepEqual(parseAnalyticsQuestion('Which CSEN301 tutorial groups in room C7.201 are almost full for Spring 2026/2027?'), {
    courseCode: 'CSEN 301',
    room: 'C7.201',
    building: 'C7',
    componentType: 'tutorial',
    status: 'almost_full',
    termLabel: 'Spring 2026/2027',
  });
});

test('compacts analytics into aggregate-only context and rejects unsupported claims', () => {
  const data = compactAnalyticsAssistantData(views);
  assert.equal(data.demandSupply.courses[0].maxShortage, 12);
  assert.doesNotMatch(JSON.stringify(data), /private-value|studentId/);
  assert.equal(isAnalyticsAnswerGrounded('CSEN 301 has a 12-seat shortage.', 'Which course has the largest shortage?', data), true);
  assert.equal(isAnalyticsAnswerGrounded('CSEN 999 has an 18-seat shortage.', 'Which course has the largest shortage?', data), false);
});

test('returns a useful deterministic answer when the analytics LLM is unavailable', () => {
  const data = compactAnalyticsAssistantData(views);
  const answer = buildAnalyticsFallback('Which courses have the biggest seat shortages?', data);
  assert.match(answer, /12 seats/);
  assert.match(answer, /CSEN 301/);
});

test('uses the configured LLM for grounded analytics answers and tolerates provider outages', async () => {
  process.env.LLM_PROVIDER = 'api';
  setLlmTransport(async (system, user) => {
    assert.match(system, /aggregated dashboard data/);
    assert.equal(JSON.parse(user).question, 'Which course has the largest shortage for STUDENT_1? Contact EMAIL_1');
    assert.doesNotMatch(user, /55-70001|private@example\.com/);
    return { answer: 'CSEN 301 has a shortage of 12 seats.' };
  });
  const data = compactAnalyticsAssistantData(views);
  assert.deepEqual(await answerAnalyticsWithLlm('Which course has the largest shortage for 55-70001? Contact private@example.com', data), {
    answer: 'CSEN 301 has a shortage of 12 seats.',
    model: 'hosted',
    source: 'llm',
  });

  setLlmTransport(async () => { throw new Error('offline'); });
  setLocalLlmTransport(async () => { throw new Error('offline'); });
  assert.equal(await answerAnalyticsWithLlm('Which course has the largest shortage?', data), null);
});
