import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import RemovalRequest from '../models/RemovalRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { GRADUATION_PLAN_STATUSES } from '../constants/graduationPlan.js';
import { refreshAllWorkflowStatuses } from './workflowStatusService.js';

const STUDENT_TYPE_LABELS = {
  [ROLES.NORMAL_STUDENT]: 'Normal Student',
  [ROLES.ADVISING_STUDENT]: 'Advising Student',
};

const OPEN_ADVISING_STATUSES = new Set([
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Reopened',
]);

const isPopulated = (value) =>
  value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, '_id');
const idOf = (value) => (value == null ? null : String(isPopulated(value) ? value._id : value));

function requestRecord(type, request, status, link) {
  return {
    type,
    id: request?._id ? String(request._id) : null,
    status,
    link,
  };
}

export function buildPendingWorkDashboard(profiles, requests) {
  const students = profiles
    .filter((profile) => STUDENT_TYPE_LABELS[profile.user?.role])
    .map((profile) => {
      const studentType = STUDENT_TYPE_LABELS[profile.user.role];
      return {
        id: String(profile._id),
        userId: idOf(profile.user),
        fullName: profile.user.fullName || '',
        studentId: profile.studentId || '',
        email: profile.user.email || '',
        studentType,
        advisor: isPopulated(profile.advisor)
          ? { id: String(profile.advisor._id), fullName: profile.advisor.fullName || '' }
          : null,
        status: profile.workflowStatus || null,
        blockingStep: profile.blockingStep || null,
        pendingRequests: [],
      };
    });

  const profileById = new Map(profiles.map((profile) => [String(profile._id), profile]));
  const byProfile = new Map(students.map((student) => [student.id, student]));
  const add = (profileId, record) => {
    const student = byProfile.get(String(profileId));
    if (student) student.pendingRequests.push(record);
  };

  for (const request of requests.removals) {
    add(request.student, requestRecord('Mandatory Course Removal', request, request.status, `/removal-requests?requestId=${request._id}`));
  }
  for (const request of requests.extraHours) {
    add(request.studentProfile, requestRecord('Extra Hours', request, request.status, `/extra-hours-history?requestId=${request._id}`));
    if (request.status === 'Awaiting Payment Choice') {
      add(
        request.studentProfile,
        requestRecord('Unresolved Payment', request, request.status, `/extra-hours-history?requestId=${request._id}`),
      );
    }
  }
  for (const request of requests.graduationPlans) {
    add(request.student, requestRecord('Graduation Plan', request, request.status, `/graduation-plans?planId=${request._id}`));
  }
  for (const request of requests.exitExams) {
    add(request.student, requestRecord('Exit Exam', request, request.status, `/exit-exams?requestId=${request._id}`));
  }
  for (const payment of requests.unresolvedPayments) {
    add(
      payment.studentProfile,
      requestRecord('Unresolved Payment', payment, payment.status, `/extra-hours-history?requestId=${payment.request}`),
    );
  }

  for (const student of students) {
    const profile = profileById.get(student.id);
    const hasType = (type) => student.pendingRequests.some((request) => request.type === type);
    if (student.status === 'Swap Request Open') {
      student.pendingRequests.push(requestRecord('Group Swap', null, student.status, '/students'));
    }
    if ((profile.pendingRequestTypes || []).includes('Slot Change') && !hasType('Slot Change')) {
      student.pendingRequests.push(requestRecord('Slot Change', null, 'Pending', '/slot-change-requests'));
    }
    if ((profile.pendingRequestTypes || []).includes('Mandatory Course Removal') && !hasType('Mandatory Course Removal')) {
      student.pendingRequests.push(requestRecord('Mandatory Course Removal', null, 'Pending', '/removal-requests'));
    }
    if ((profile.pendingRequestTypes || []).includes('Extra Hours') && !hasType('Extra Hours')) {
      student.pendingRequests.push(requestRecord('Extra Hours', null, 'Pending', '/extra-hours-history'));
    }
    if ((profile.pendingRequestTypes || []).includes('Graduation Plan') && !hasType('Graduation Plan')) {
      student.pendingRequests.push(requestRecord('Graduation Plan', null, 'Pending', '/graduation-plans'));
    }
    if ((profile.pendingRequestTypes || []).includes('Exit Exam') && !hasType('Exit Exam')) {
      student.pendingRequests.push(requestRecord('Exit Exam', null, 'Pending', '/exit-exams'));
    }
  }

  const byStudentType = {};
  const byAdvisor = {};
  const byRequestType = {};
  for (const student of students) {
    (byStudentType[student.studentType] ||= []).push(student);
    const advisorId = student.advisor?.id || 'unassigned';
    const advisorGroup = byAdvisor[advisorId] || {
      advisorName: student.advisor?.fullName || 'Unassigned',
      students: [],
    };
    advisorGroup.students.push(student);
    byAdvisor[advisorId] = advisorGroup;
    for (const request of student.pendingRequests) {
      (byRequestType[request.type] ||= []).push({ ...student, request });
    }
  }

  const pendingRequestCount = students.reduce((sum, student) => sum + student.pendingRequests.length, 0);
  const openAdvisingSchedules = students.filter(
    (student) => student.studentType === 'Advising Student' && OPEN_ADVISING_STATUSES.has(student.status),
  ).length;

  return {
    metrics: {
      totalStudents: students.length,
      openAdvisingSchedules,
      pendingRequests: pendingRequestCount,
    },
    students,
    byStudentType,
    byRequestType,
    byAdvisor,
  };
}

export async function getCoordinatorPendingWork() {
  await refreshAllWorkflowStatuses();
  const [profiles, removals, extraHours, graduationPlans, exitExams, unresolvedPayments] = await Promise.all([
    StudentProfile.find({})
      .select('user studentId studentType advisor workflowStatus blockingStep pendingRequestTypes')
      .populate('user', 'fullName email role')
      .populate('advisor', 'fullName email')
      .lean(),
    RemovalRequest.find({ status: 'Pending' }).select('_id student status').lean(),
    ExtraHoursRequest.find({
      $or: [
        { coordinatorDecision: { $in: ['Pending', 'pending'] } },
        { status: { $in: ['Pending Approval', 'Awaiting Payment Choice'] } },
      ],
    }).select('_id studentProfile status coordinatorDecision').lean(),
    GraduationPlan.find({ status: GRADUATION_PLAN_STATUSES.SUBMITTED }).select('_id student status').lean(),
    ExitExamRequest.find({ status: 'Pending' }).select('_id student status').lean(),
    ExtraHoursPayment.find({ status: { $in: ['failed', 'cancelled'] } })
      .select('_id request studentProfile status')
      .lean(),
  ]);

  return buildPendingWorkDashboard(profiles, {
    removals,
    extraHours,
    graduationPlans,
    exitExams,
    unresolvedPayments,
  });
}
