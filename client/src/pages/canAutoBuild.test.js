import { describe, expect, it } from 'vitest';
import { canAutoBuild } from './AdvisorStudentDetails';

const base = { term: { id: 't1' }, schedule: { id: 's1', editable: true, selectedCourses: [] }, mandatoryCandidates: [] };

describe('canAutoBuild', () => {
  it('needs a term and something to place', () => {
    expect(canAutoBuild(null)).toBe(false);
    expect(canAutoBuild({ ...base, term: null, mandatoryCandidates: [{ courseId: 'c' }] })).toBe(false);
    expect(canAutoBuild(base)).toBe(false);
  });

  it('accepts selected or mandatory courses on an editable or not-yet-created draft', () => {
    expect(canAutoBuild({ ...base, schedule: { ...base.schedule, selectedCourses: [{ courseId: 'c' }] } })).toBe(true);
    expect(canAutoBuild({ ...base, schedule: { id: null }, mandatoryCandidates: [{ courseId: 'c' }] })).toBe(true);
  });

  it('rejects locked drafts and mandatory courses that are all pending removal', () => {
    expect(canAutoBuild({ ...base, schedule: { id: 's1', editable: false, selectedCourses: [{ courseId: 'c' }] } })).toBe(false);
    expect(canAutoBuild({ ...base, mandatoryCandidates: [{ courseId: 'c', pendingRemoval: true }] })).toBe(false);
  });
});
