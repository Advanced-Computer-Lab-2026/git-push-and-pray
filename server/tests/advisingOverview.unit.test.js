import test from 'node:test';
import assert from 'node:assert/strict';
import { getBachelorEligibility } from '../src/services/advisingOverviewService.js';

test('bachelor eligibility reuses an already-loaded course catalog', async () => {
  const courseCatalog = [
    { code: 'AS 102', major: 'All', recommendedSemester: 1 },
    { code: 'SM 101', major: 'All', recommendedSemester: 1 },
    { code: 'CPS 402', major: 'All', recommendedSemester: 4 },
    { code: 'RPW 401', major: 'All', recommendedSemester: 4 },
    { code: 'CS 601', major: 'DMET', additionalCohorts: [{ major: 'CS', semester: 6 }] },
  ];
  const results = courseCatalog.map((course) => ({ course, passed: true }));

  assert.deepEqual(
    await getBachelorEligibility({ major: 'CS' }, results, courseCatalog),
    { eligible: true, reason: null },
  );
});
