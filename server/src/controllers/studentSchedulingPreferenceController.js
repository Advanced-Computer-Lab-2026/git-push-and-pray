import { success } from '../utils/apiResponse.js';
import {
  getMyPreferences,
  listPreferenceTerms,
  saveMyPreferences,
} from '../services/studentSchedulingPreferenceService.js';

const respond = (handler) => async (req, res, next) => {
  try {
    const result = await handler(req);
    return success(res, result.data, result.message, result.statusCode);
  } catch (error) {
    return next(error);
  }
};

// Req 57: terms the advising student can submit preferences for, with their deadlines
export const listStudentSchPrefTerms = respond(listPreferenceTerms);

// Req 57: the student's own preferences for ?termId=
export const getStudentSchPref = respond(getMyPreferences);

// Req 57: submit or update preferences for body.termId before the advising deadline
export const saveStudentSchPref = respond(saveMyPreferences);
