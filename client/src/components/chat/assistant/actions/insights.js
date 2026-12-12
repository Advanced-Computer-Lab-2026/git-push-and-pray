import { askAnalyticsQuestion } from '../../../../services/analyticsService';
import { askRiskQuestion, getRiskSummary } from '../../../../services/riskService';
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
    description: 'Answer questions using aggregated Capacity & Demand Analytics data, including course demand, published seats, room utilization, fill rates, slot-change hotspots and recommendations',
    match: [
      ['capacity', 'demand', 'seat', 'analytics', 'utilization', 'fill rate', 'hotspot', 'shortage', 'supply', 'recommendation', 'slot', 'room', 'group'],
      ['summary', 'summarize', 'question', 'which', 'what', 'how', 'show', 'tell', 'compare', 'highest', 'lowest', 'biggest', 'most', 'full', 'underused', 'recommend'],
    ],
    examples: [
      'Which courses have the biggest seat shortages?',
      'What time blocks have the highest room utilization?',
      'Summarize slot-change hotspots and recommendations',
    ],
    params: [{
      name: 'question',
      free: true,
      extract: (text) => String(text || '').trim(),
      resolve: async (value) => {
        const question = String(value || '').trim();
        return question ? { value: question, label: question } : { error: 'Please ask a question about the analytics data.' };
      },
    }],
    confirm: null,
    run: async ({ question }) => {
      const result = await askAnalyticsQuestion(question);
      const term = result.term
        ? ` (${result.term.season} ${result.term.academicYear})`
        : '';
      const sourceNote = result.source === 'fallback' ? 'Based on the available analytics data: ' : '';
      return {
        reply: `${sourceNote}${result.answer}${term}`,
        model: result.model,
      };
    },
  },
  {
    id: 'query_risk_radar',
    roles: [CO, ADV, ADM],
    description: 'Find Risk Radar students by name, ID, level or signal and explain their scores',
    match: [['risk', 'radar'], ['why', 'find', 'filter', 'score', 'gpa', 'who', 'detail']],
    examples: ['Find critical risk scores', 'Filter Risk Radar by probation', 'Who has a worsening risk score?'],
    params: [{ name: 'question', free: true, extract: text => text.trim(), resolve: async value => ({ value, label: value }) }],
    confirm: null,
    run: ({ question }, ctx) => askRiskQuestion(question, ctx.lastRiskStudent),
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
