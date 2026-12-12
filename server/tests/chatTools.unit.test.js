import test from 'node:test';
import assert from 'node:assert/strict';
import { composeDraft } from '../src/services/chat/replyTemplates.js';
import { CHAT_TOOLS } from '../src/services/chat/tools.js';

test('roadmap tool reads only the request context and returns compact course-path data', async () => {
  const roadmap = {
    student: {
      fullName: 'Private Student Name',
      studentId: '55-70001',
      major: 'CS',
      currentSemester: 7,
      gpa: 2.9,
      standing: 'Good Standing',
      completedHours: 100,
      totalHours: 150,
      remainingHours: 50,
      percentProgress: 67,
      completedCoursesCount: 12,
      inProgressCoursesCount: 2,
      failedCoursesCount: 0,
      unattendedCoursesCount: 0,
      remainingCoursesCount: 2,
    },
    term: { season: 'Spring', academicYear: '2026/2027' },
    nodes: [
      {
        code: 'CSEN 602',
        name: 'Operating Systems',
        creditHours: 4,
        semester: 6,
        status: 'available',
        offeringSeasons: ['Spring'],
        prerequisites: ['CSEN 301'],
        missingPrereqs: [],
        directUnlocks: ['CSEN 702'],
        onCriticalPath: true,
        eligibleThisSemester: true,
        isElectiveSlot: false,
      },
      {
        code: 'CSEN 702',
        name: 'Advanced Operating Systems',
        creditHours: 4,
        semester: 7,
        status: 'locked',
        offeringSeasons: ['Winter'],
        prerequisites: ['CSEN 602'],
        missingPrereqs: ['CSEN 602'],
        directUnlocks: [],
        onCriticalPath: true,
        eligibleThisSemester: false,
        isElectiveSlot: false,
      },
    ],
    criticalPath: {
      chain: ['CSEN 602', 'CSEN 702'],
      minTermsRequired: 2,
      termSchedule: [{ code: 'CSEN 602', season: 'Spring', academicYear: '2026/2027' }],
    },
    earliestGraduationTerm: { season: 'Winter', academicYear: '2027/2028' },
    dataWarnings: [],
  };
  const requestedUsers = [];
  const result = await CHAT_TOOLS.get_my_degree_roadmap.run({
    userId: 'signed-in-user',
    roadmap: async () => {
      requestedUsers.push('signed-in-user');
      return roadmap;
    },
  });
  const draft = composeDraft([{ name: 'get_my_degree_roadmap', result }]);

  assert.deepEqual(requestedUsers, ['signed-in-user']);
  assert.equal(result.courses[1].missingPrereqs[0], 'CSEN 602');
  assert.equal(result.link, '/roadmap');
  assert.match(draft, /100 of 150 credit hours done/);
  assert.match(draft, /CSEN 702.*needs CSEN 602/);
  assert.match(draft, /Spring 2026\/2027/);
  assert.doesNotMatch(JSON.stringify(result), /Private Student Name|55-70001/);
});
