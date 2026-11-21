import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPendingWorkDashboard } from '../src/services/coordinatorPendingWorkService.js';

test('Req 122: pending work is grouped by student type, request type, and assigned or unassigned advisor', () => {
  const profiles = [
    {
      _id: 'profile-normal',
      studentId: '52-10001',
      workflowStatus: 'Swap Request Open',
      blockingStep: 'Waiting for a matching whole-schedule swap',
      user: { _id: 'user-normal', role: 'normal-student', fullName: 'Nour Student', email: 'nour@student.guc.edu.eg' },
      advisor: null,
      pendingRequestTypes: [],
    },
    {
      _id: 'profile-advising',
      studentId: '52-10002',
      workflowStatus: 'Ready to Process',
      blockingStep: 'Coordinator to process the schedule',
      user: { _id: 'user-advising', role: 'advising-student', fullName: 'Hana Student', email: 'hana@student.guc.edu.eg' },
      advisor: { _id: 'advisor-id', fullName: 'Mona Advisor' },
      pendingRequestTypes: [],
    },
  ];
  const dashboard = buildPendingWorkDashboard(profiles, {
    removals: [{ _id: 'removal-id', student: 'profile-advising', status: 'Pending' }],
    extraHours: [],
    graduationPlans: [],
    exitExams: [],
    unresolvedPayments: [],
  });

  assert.deepEqual(dashboard.metrics, {
    totalStudents: 2,
    openAdvisingSchedules: 1,
    pendingRequests: 2,
  });
  assert.equal(dashboard.byStudentType['Normal Student'][0].status, 'Swap Request Open');
  assert.equal(dashboard.byRequestType['Mandatory Course Removal'][0].studentId, '52-10002');
  assert.equal(dashboard.byAdvisor.unassigned.students[0].studentId, '52-10001');
  assert.equal(dashboard.byAdvisor['advisor-id'].students[0].blockingStep, 'Coordinator to process the schedule');
  assert.equal(dashboard.byStudentType['Normal Student'][0].pendingRequests[0].type, 'Group Swap');
});
