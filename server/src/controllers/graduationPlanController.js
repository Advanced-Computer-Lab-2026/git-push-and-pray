// Requirements 103-107, 110, 111: HTTP layer over graduationPlanService.
import { success } from '../utils/apiResponse.js';
import {
  createPlan,
  deletePlan,
  getPlan,
  getStudentGraduationStatus,
  listPlans,
  submitPlan,
  updatePlan,
} from '../services/graduationPlanService.js';

export async function remainingForStudent(req, res, next) {
  try {
    const data = await getStudentGraduationStatus(req.params.studentId);
    return success(res, data, 'Graduation requirements retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function create(req, res, next) {
  try {
    const advisorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await createPlan(advisorId, req.body);
    return success(res, data, 'Graduation plan created as a private draft.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function update(req, res, next) {
  try {
    const advisorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await updatePlan(advisorId, req.params.id, req.body);
    return success(res, data, 'Graduation plan updated.');
  } catch (error) {
    return next(error);
  }
}

export async function remove(req, res, next) {
  try {
    const advisorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await deletePlan(advisorId, req.params.id);
    return success(res, data, 'Draft graduation plan deleted.');
  } catch (error) {
    return next(error);
  }
}

export async function submit(req, res, next) {
  try {
    const advisorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await submitPlan(advisorId, req.params.id);
    return success(res, data, 'Graduation plan submitted for Coordinator review.');
  } catch (error) {
    return next(error);
  }
}

export async function list(req, res, next) {
  try {
    const data = await listPlans(req.user, req.query);
    return success(res, data, 'Graduation plans retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function getOne(req, res, next) {
  try {
    const data = await getPlan(req.user, req.params.id);
    return success(res, data, 'Graduation plan retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}
