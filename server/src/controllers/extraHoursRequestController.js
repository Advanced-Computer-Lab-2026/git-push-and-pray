import {
  createExtraHoursRequest,
  decideExtraHoursRequest,
  getApprovedRequestForStudent,
  getExtraHoursRequestDetails,
  getStudentExtraHoursEligibility,
  listApprovedRequestsForStudent,
  listCoordinatorExtraHoursRequests,
} from '../services/extraHoursRequestService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 88: GET /api/extra-hours-requests/approved
export async function listMyApproved(req, res, next) {
  try {
    const requests = await listApprovedRequestsForStudent(currentUserId(req));
    return success(res, { requests }, 'Approved extra-hours requests retrieved');
  } catch (error) {
    return next(error);
  }
}

// Req 88: GET /api/extra-hours-requests/approved/:id
export async function getMyApproved(req, res, next) {
  try {
    const request = await getApprovedRequestForStudent(currentUserId(req), req.params.id);
    return success(res, { request }, 'Approved extra-hours request retrieved');
  } catch (error) {
    return next(error);
  }
}

// Req 83: GET /api/extra-hours-requests/students/:studentId/eligibility
export async function getEligibility(req, res, next) {
  try {
    const studentIdentifier = req.params.studentId || req.query.studentId;
    const data = await getStudentExtraHoursEligibility(currentUserId(req), studentIdentifier);
    return success(res, data, 'Extra-hours eligibility details retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

// Req 83: POST /api/extra-hours-requests and POST /api/extra-hours-requests/students/:studentId
export async function createRequest(req, res, next) {
  try {
    const studentId = req.params.studentId || req.body.studentId || req.body.student;
    const payload = { ...req.body, studentId };
    const request = await createExtraHoursRequest(currentUserId(req), payload);
    return res.status(201).json({
      success: true,
      message: 'Extra-hours request submitted successfully',
      data: { request },
    });
  } catch (error) {
    return next(error);
  }
}

// GET /api/extra-hours-requests/:id
export async function getRequestDetails(req, res, next) {
  try {
    const request = await getExtraHoursRequestDetails(req.params.id);
    return success(res, { request }, 'Extra-hours request retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

// Req 84, 85, 86: GET /api/extra-hours-requests (Coordinator view, search, filter)
export async function listCoordinatorRequests(req, res, next) {
  try {
    const requests = await listCoordinatorExtraHoursRequests(req.query);
    return success(res, { requests }, 'Extra-hours requests retrieved successfully');
  } catch (error) {
    return next(error);
  }
}

// Req 87: PATCH /api/extra-hours-requests/:id/decision
export async function submitDecision(req, res, next) {
  try {
    const request = await decideExtraHoursRequest(currentUserId(req), req.params.id, req.body);
    const actionLabel = request.coordinatorDecision === 'Approved' ? 'approved' : 'rejected';
    return success(res, { request }, `Extra-hours request ${actionLabel} successfully`);
  } catch (error) {
    return next(error);
  }
}

// Req 87: POST /api/extra-hours-requests/:id/approve
export async function approveRequest(req, res, next) {
  try {
    const request = await decideExtraHoursRequest(currentUserId(req), req.params.id, {
      ...req.body,
      decision: 'Approved',
    });
    return success(res, { request }, 'Extra-hours request approved successfully');
  } catch (error) {
    return next(error);
  }
}

// Req 87: POST /api/extra-hours-requests/:id/reject
export async function rejectRequest(req, res, next) {
  try {
    const request = await decideExtraHoursRequest(currentUserId(req), req.params.id, {
      ...req.body,
      decision: 'Rejected',
    });
    return success(res, { request }, 'Extra-hours request rejected successfully');
  } catch (error) {
    return next(error);
  }
}
