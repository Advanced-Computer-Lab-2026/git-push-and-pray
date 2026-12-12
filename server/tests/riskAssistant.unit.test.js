import test from 'node:test';
import assert from 'node:assert/strict';
import { answerFromRiskEvidence, selectRiskEvidence } from '../src/services/riskAssistantService.js';

const entries = Array.from({ length: 20 }, (_, i) => ({
  student: { fullName: 'Student ' + i, studentId: '49-' + (10000 + i), gpa: 2 + i / 10, major: 'CS', advisor: { id: i % 2 ? 'a' : 'b' } },
  signalKeys: ['probation'], breakdown: [{ key: 'probation', label: 'On probation' }],
  level: 'High', score: 60 - i, trend: 'up',
}));

test('finds a student beyond the first displayed rows and respects advisor scope', () => {
  const query = 'What is the risk score for 49-10019?';
  assert.equal(selectRiskEvidence(entries, query, { mine: true }, 'a').rows[0].studentId, '49-10019');
  assert.equal(selectRiskEvidence(entries, query, { mine: true }, 'b').total, 0);
  assert.equal(selectRiskEvidence(entries, 'Details for Student 19', {}, '').total, 1);
});

test('aggregates the filtered population before limiting displayed rows', () => {
  const all = selectRiskEvidence(entries, 'Filter to high risk on probation', {}, '');
  assert.equal(all.total, 20);
  assert.equal(all.rows.length, 12);
  assert.equal(all.filters.signal, 'probation');
  const cohort = selectRiskEvidence(entries, 'How many have GPA above 3?', {}, '');
  assert.equal(cohort.counts.High, 9);
  assert.equal(selectRiskEvidence(entries, 'Find student named Missing Person', {}, '').total, 0);
});

test('answers Risk Radar questions directly from evidence without a model call', () => {
  const evidence = selectRiskEvidence(entries, 'What is the risk score for 49-10019?', {}, '');
  const answer = answerFromRiskEvidence(evidence);

  assert.match(answer.reply, /1 matching students: 1 high\./);
  assert.match(answer.reply, /Student 19 \(49-10019\) — High, score 41/);
  assert.equal(answer.model, undefined);
});
