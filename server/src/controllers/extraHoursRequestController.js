import {
  createExtraHoursRequest,
  getApprovedRequestForStudent,
  getExtraHoursRequestDetails,
  getStudentExtraHoursEligibility,
  listApprovedRequestsForStudent,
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
