import { AppError } from './AppError.js';

export const BACHELOR_PROJECT_NAME = /^(bachelor('s)? project|bachelor thesis)$/i;
export const BACHELOR_SEASONS = ['Winter', 'Spring'];

export function companionCategory(course) {
  if (/^german(?:\s|$)|^seminar$|^introduction to management$|^project management$/i.test(course.name?.trim())) {
    return 'humanities';
  }
  return course.courseType?.toLowerCase() === 'core' ? 'core' : null;
}

export function assertCompanionLimits(courses) {
  const categories = courses.map(companionCategory);
  if (categories.includes(null) || categories.filter((type) => type === 'core').length > 2 ||
    categories.filter((type) => type === 'humanities').length > 2) {
    throw new AppError(
      'The bachelor project can be taken with up to two core courses and two approved humanities courses.',
      409,
    );
  }
}

export const isSettledExtraHours = (request) =>
  String(request.coordinatorDecision).toLowerCase() === 'approved' &&
  ['Paid', 'Deferred to Next Installment'].includes(request.status);
