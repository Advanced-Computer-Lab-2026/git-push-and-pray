import { success } from '../utils/apiResponse.js';
import {
  submitAdvisorSchPref as submitAdvisorSchPrefService,
  listAdvisorSchPref as listAdvisorSchPrefService,
  getAdvisorSchPref as getAdvisorSchPrefService,
  updateAdvisorSchPref as updateAdvisorSchPrefService,
} from '../services/submit_update_advisor_sch_prefService.js';

export async function submitAdvisorSchPref(req, res, next) {
  try {
    const result = await submitAdvisorSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function listAdvisorSchPref(req, res, next) {
  try {
    const result = await listAdvisorSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function getAdvisorSchPref(req, res, next) {
  try {
    const result = await getAdvisorSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function updateAdvisorSchPref(req, res, next) {
  try {
    const result = await updateAdvisorSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}
