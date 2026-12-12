import { getAnalyticsSummary } from '../../../../services/analyticsService';
import { getRiskSummary } from '../../../../services/riskService';
import { apiClient } from '../../../../services/apiClient';
import { ADM, ADV, CO, studentParam } from './helpers';

const formatRiskCounts = (byLevel = {}) =>
  ['Critical', 'High', 'Medium', 'Low']
    .map((level) => `${byLevel[level] || 0} ${level.toLowerCase()}`)
    .join(', ');

export const INSIGHT_ACTIONS = [
  {
    id: 'read_capacity_analytics',
    roles: [CO, ADM],
    description: 'Read the current capacity and demand analytics summary',
    match: [['capacity', 'demand', 'seat', 'analytics'], ['summary', 'shortage', 'utilization', 'fill rate']],
    examples: ['Show the capacity and demand analytics summary'],
    params: [],
    confirm: null,
    run: async () => {
      const summary = await getAnalyticsSummary();
      const term = summary.term
        ? ` for ${summary.term.season} ${summary.term.academicYear}`
        : '';
      return {
        reply: `Capacity and demand analytics${term}: ${summary.totalPublishedSeats} published seats, ${summary.totalAssignedSeats} assigned, ${summary.overallSeatUtilizationPercent}% seat utilization, ${summary.shortageCoursesCount} course shortages (${summary.totalSeatShortage} seats), and ${summary.hotspotsCount} slot-change requests.`,
      };
    },
  },
  {
    id: 'read_risk_radar_summary',
    roles: [ADV, CO, ADM],
    description: 'Read the Student Risk Radar overview',
    match: [['risk', 'at-risk', 'at risk'], ['summary', 'radar', 'overview', 'students']],
    examples: ['Summarize students on the Risk Radar'],
    params: [],
    confirm: null,
    run: async (params, ctx) => {
      const summary = await getRiskSummary(ctx.role === ADV ? { advisorId: 'me' } : {});
      const recent = summary.newlyCriticalThisWeekCount
        ? ` ${summary.newlyCriticalThisWeekCount} became critical this week.`
        : '';
      return {
        reply: `Risk Radar: ${summary.totalStudents} advising students — ${formatRiskCounts(summary.byLevel)}.${recent}`,
      };
    },
  },
  {
    id: 'open_auto_builder',
    roles: [ADV, CO],
    description: 'Open the Auto-Builder for a student schedule',
    match: [['auto-build', 'auto builder', 'auto-builder'], ['schedule', 'student']],
    examples: ['Open the Auto-Builder schedule for 49-10005'],
    params: [studentParam()],
    confirm: null,
    run: async ({ student }, ctx) => {
      let userId = student.userId;
      if (!userId && ctx.role === ADV) {
        const { data } = await apiClient.get(`/advisor/students/${encodeURIComponent(student.studentId)}`);
        userId = data.data?.userId;
      }
      if (!userId) throw new Error(`Could not resolve the account for ${student.fullName}.`);
      return {
        reply: `Opening the Auto-Builder for ${student.fullName} (${student.studentId}).`,
        navigate: `/auto-builder/${encodeURIComponent(userId)}`,
      };
    },
  },
];
