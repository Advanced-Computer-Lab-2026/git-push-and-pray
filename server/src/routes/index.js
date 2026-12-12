import { Router } from 'express';
import authRouter from './auth.routes.js';
import usersRouter from './users.routes.js';
import notificationsRouter from './notifications.routes.js';
import mailRoutes from './mailRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import termRoutes from './termRoutes.js';
import courseRoutes from './courseRoutes.js';
import advisorRouter from './advisors.js';
import advisorStudentRouter from './advisorRoutes.js';
import adminCourseRouter from './adminCourseRoutes.js';
import studentsRouter from './students.js';
import studentSchedulingPreferencesRouter from './studentSchedulingPreferences.js';
import viewAdvisorScheduleRouter from './view_advisor_schedule_router.js';
import viewAdvisorFailedUnattendedCoursesRouter from './view_advisor_failed_unattended_courses_router.js';
import academicRecordsRoutes from './academicRecordsRoutes.js';
import viewAdvisorWalletBalTransRouter from './view_advisor_wallet_bal_trans.js';
import courseDetailsRoutes from './courseDetailsRoutes.js';
import swapGroupsRoutes from './swapGroupsRoutes.js';
import processedScheduleRoutes from './processedScheduleRoutes.js';
import scheduleTemplateRoutes from './scheduleTemplateRoutes.js';
import weeklyScheduleRoutes from './weeklyScheduleRoutes.js';
import graduationRoutes from './graduationRoutes.js';
import slotAssignmentRoutes from './slotAssignmentRoutes.js';
import scheduleWorkflowRoutes from './scheduleWorkflowRoutes.js';
import mandatoryRemovalRequestRoutes from './mandatoryRemovalRequestRoutes.js';
import coordinatorRemovalRequestRoutes from './coordinatorRemovalRequestRoutes.js';
import graduationPlanRoutes from './graduationPlanRoutes.js';
import graduationPlanStudentRoutes from './graduationPlanStudentRoutes.js';
import exitExamStudentRoutes from './exitExamStudentRoutes.js';
import mandatoryCourseSelectionRoutes from './mandatoryCourseSelectionRoutes.js';
import extraHoursRequestRoutes from './extraHoursRequestRoutes.js';
import extraHoursPaymentChoiceRoutes from './extraHoursPaymentChoiceRoutes.js';
import extraHoursPaymentNowRoutes from './extraHoursPaymentNowRoutes.js';
import extraHoursDeferredInstallmentRoutes from './extraHoursDeferredInstallmentRoutes.js';
import extraHoursGatewayRetryRoutes from './extraHoursGatewayRetryRoutes.js';
import extraHoursReceiptConfirmationRoutes from './extraHoursReceiptConfirmationRoutes.js';
import extraHoursFinancialHistoryRoutes from './extraHoursFinancialHistoryRoutes.js';
import extraHoursStatusHistoryRoutes from './extraHoursStatusHistoryRoutes.js';
import extraHoursWithdrawRoutes from './extraHoursWithdrawRoutes.js';
import scheduleActivityHistoryRoutes from './scheduleActivityHistoryRoutes.js';
import calendarIntegrationRoutes from './calendarIntegrationRoutes.js';
import scheduleHistoryRoutes from './scheduleHistoryRoutes.js';
import extraHoursRecordsRoutes from './extraHoursRecordsRoutes.js';
import extraHoursReversalRoutes from './extraHoursReversalRoutes.js';
import coordinatorPendingWorkRoutes from './coordinatorPendingWorkRoutes.js';
import advisingDeadlineReminderRoutes from './advisingDeadlineReminderRoutes.js';
import slotChangeRequestRoutes from './slotChangeRequestRoutes.js';
import swapRequestRoutes from './swapRequestRoutes.js';
import peerTutorRoutes from './peerTutorRoutes.js';
import roadmapRoutes from './roadmapRoutes.js';
import chatRoutes from './chatRoutes.js';
import assistantRoutes from './assistantRoutes.js';
import riskRoutes from './riskRoutes.js';
import autoBuilderRoutes from './autoBuilderRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';
import opportunityRoutes from './opportunityRoutes.js';

const router = Router();

router.use('/auth', authRouter);
router.use('/users', usersRouter);
router.use('/notifications', notificationsRouter);
// Peer Tutor Program: tutoring pairings, AI practice tests and rewards
router.use('/peer-tutor', peerTutorRoutes);
// Extracurricular opportunities with pay and completion certificates, for all students
router.use('/opportunities', opportunityRoutes);
// Feature 2: "Ask the Advisor" AI chatbot with GPA planner (local Ollama model)
router.use('/chat', chatRoutes);
// Chatbot "Do it for me" mode: interprets commands for every role (actions run through the normal API)
router.use('/assistant', assistantRoutes);
router.use('/slot-change-requests', slotChangeRequestRoutes);
// Requirement 123: recorded schedule history (per student and global)
router.use('/schedule-history', scheduleHistoryRoutes);
router.use('/calendar-integrations', calendarIntegrationRoutes);
router.use('/coordinator', coordinatorPendingWorkRoutes);
router.use('/reminders', advisingDeadlineReminderRoutes);
router.use('/mails', mailRoutes);
router.use('/terms', termRoutes);
router.use('/courses', courseRoutes);
router.use('/offerings', offeringRoutes);
router.use('/students', studentsRouter);
router.use('/student-scheduling-preferences', studentSchedulingPreferencesRouter);
router.use('/advising', viewAdvisorScheduleRouter);
router.use('/advisor', advisorStudentRouter);
router.use('/admin', adminCourseRouter);
router.use('/advisors', advisorRouter);
router.use('/advisor-courses', viewAdvisorFailedUnattendedCoursesRouter);
// Requirement 64: advisor requests removal of a mandatory course
router.use('/advisor-courses', mandatoryRemovalRequestRoutes);
// Requirement 63: advisor / coordinator selects mandatory courses for an advising student's draft schedule
router.use('/advisor-courses', mandatoryCourseSelectionRoutes);
// Requirements 65-69: coordinator views, searches, filters, inspects, and approves/rejects removal requests
router.use('/mandatory-removal-requests', coordinatorRemovalRequestRoutes);
// Requirements 112-113: Coordinators search and review submitted graduation plans.
router.use('/graduation-plans', graduationPlanRoutes);
// Requirement 114: advising students view their own accepted graduation plan.
router.use('/my-graduation-plan', graduationPlanStudentRoutes);
// Requirement 115: advising students view the status and Coordinator response for their exit-exam requests.
router.use('/my-exit-exam-requests', exitExamStudentRoutes);
router.use('/advisor-wallet', viewAdvisorWalletBalTransRouter);

// Requirements 33, 34, 49: student schedule routes share the /schedules prefix
router.use('/schedules', courseDetailsRoutes);
router.use('/schedules', swapGroupsRoutes);
router.use('/schedules', swapRequestRoutes);
router.use('/schedules', processedScheduleRoutes);
router.use('/schedule-templates', scheduleTemplateRoutes);
router.use('/weekly-schedules', weeklyScheduleRoutes);
// Requirements 75-78: slot management in a student's draft schedule
router.use('/slot-management', slotAssignmentRoutes);
// Requirements 79-82: validation and status workflow of a student's draft schedule
router.use('/schedule-workflow', scheduleWorkflowRoutes);
// Requirements 124-125: Coordinators and Administrators filter and search schedule activity history.
router.use('/schedule-activity-history', scheduleActivityHistoryRoutes);
// Requirement 90: advising student chooses payment option for an approved extra-hours request
router.use('/extra-hours-requests', extraHoursPaymentChoiceRoutes);
// Requirement 91: advising student pays approved extra-hours request now via wallet or sandbox gateway
router.use('/extra-hours-requests', extraHoursPaymentNowRoutes);
// Requirement 92: advising student confirms adding approved extra-hours amount to next university installment
router.use('/extra-hours-requests', extraHoursDeferredInstallmentRoutes);
// Requirement 93: advising student retries a failed or cancelled third-party gateway payment
router.use('/extra-hours-requests', extraHoursGatewayRetryRoutes);
// Requirement 94: advising student views and downloads a payment receipt or deferred-payment confirmation
router.use('/extra-hours-requests', extraHoursReceiptConfirmationRoutes);
// Requirement 97: advising student views their extra-hours payment and deferred-charge history
router.use('/extra-hours-requests', extraHoursFinancialHistoryRoutes);
// Requirement 95: advising student / advisor / coordinator views status and decision history of an extra-hours request
router.use('/extra-hours-requests', extraHoursStatusHistoryRoutes);
// Requirement 96: advisor withdraws an extra-hours request before Coordinator approval
router.use('/extra-hours-requests', extraHoursWithdrawRoutes);
router.use('/extra-hours-records', extraHoursRecordsRoutes);
// Requirement 102: coordinator / administrator refunds a paid charge or cancels an unpaid deferred charge
router.use('/extra-hours-requests', extraHoursReversalRoutes);
// Requirement 88: advising student views Coordinator-approved extra-hours requests
router.use('/extra-hours-requests', extraHoursRequestRoutes);

// Requirements 103-111: graduation plans and exit-exam requests
router.use('/graduation', graduationRoutes);

router.use('/roadmap', roadmapRoutes);
router.use('/risk', riskRoutes);
router.use('/auto-builder', autoBuilderRoutes);
router.use('/analytics', analyticsRoutes);
router.use(academicRecordsRoutes);

export default router;