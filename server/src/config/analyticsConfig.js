import { DAYS } from '../utils/scheduleSchemas.js';
import { GUC_STANDARD_SLOTS } from '../../../shared/scheduleTimetable.mjs';

export const ANALYTICS_CONFIG = Object.freeze({
  fillRateThresholds: Object.freeze({
    fullPercent: 100,
    almostFullPercent: 90,
    underusedPercent: 30,
  }),
  recommendationRules: Object.freeze({
    rebalanceHighPercent: 85,
    rebalanceLowPercent: 30,
    minShortageGap: 1,
    minHotspotRequests: 2,
    afternoonStartTimes: Object.freeze(['13:45', '15:45']),
  }),
  days: Object.freeze([...DAYS]),
  standardTimeBlocks: Object.freeze(
    GUC_STANDARD_SLOTS.map((s) => ({
      number: s.number,
      label: `Slot ${s.number}`,
      startTime: s.startTime,
      endTime: s.endTime,
      key: `${s.startTime}-${s.endTime}`,
    })),
  ),
  demandDefinition:
    'Expected demand for a course in the selected term equals the unique count of active advising students who are eligible on the standard path (prerequisites met, course offered this season, and student semester >= recommended semester) plus forced demand from students carrying the course as a mandatory failed or unattended requirement.',
});
