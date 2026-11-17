import { GRADUATION_PLAN_RESPONSE_NOTE_MAX_LENGTH } from '../constants/graduationPlan.js';
import { AppError } from '../utils/AppError.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const SEARCH_MAX_LENGTH = 120;

export function validateGraduationPlanId(id) {
  if (!OBJECT_ID.test(String(id ?? ''))) {
    throw new AppError('Invalid graduation plan ID.', 400);
  }
  return String(id);
}

export function validateGraduationPlanSearchQuery(query = {}) {
  const rawSearch = query.search ?? query.q ?? '';
  if (typeof rawSearch !== 'string') {
    throw new AppError('search must be a single string value.', 400);
  }

  const search = rawSearch.trim();
  if (search.length > SEARCH_MAX_LENGTH) {
    throw new AppError(`search must be at most ${SEARCH_MAX_LENGTH} characters.`, 400);
  }
  return search;
}

export function validateGraduationPlanDecisionBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object.', 400);
  }

  const responseNote = typeof body.responseNote === 'string' ? body.responseNote.trim() : '';
  if (!responseNote) {
    throw new AppError('A response note is required.', 400);
  }
  if (responseNote.length > GRADUATION_PLAN_RESPONSE_NOTE_MAX_LENGTH) {
    throw new AppError(
      `The response note must be at most ${GRADUATION_PLAN_RESPONSE_NOTE_MAX_LENGTH} characters.`,
      400,
    );
  }
  return responseNote;
}
