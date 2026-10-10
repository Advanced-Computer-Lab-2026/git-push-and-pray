import { success } from '../utils/apiResponse.js';
import {
  submitStudentSchPref as submitStudentSchPrefService,
  listStudentSchPref as listStudentSchPrefService,
  getStudentSchPref as getStudentSchPrefService,
  updateStudentSchPref as updateStudentSchPrefService,
} from '../services/studentSchedulingPreferenceService.js';

export async function submitStudentSchPref(req, res, next) {
  try {
    const result = await submitStudentSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function listStudentSchPref(req, res, next) {
  try {
    const result = await listStudentSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function getStudentSchPref(req, res, next) {
  try {
    const result = await getStudentSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}

export async function updateStudentSchPref(req, res, next) {
  try {
    const result = await updateStudentSchPrefService(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    next(error);
  }
}
