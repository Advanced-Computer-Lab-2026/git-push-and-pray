import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_PAY, OPPORTUNITY_STATUSES, OPPORTUNITY_TYPES, SIGNUP_STATUS } from '../constants/opportunity.js';
import {
  createOpportunity,
  decideCompletions,
  getCertificate,
  listAllOpportunities,
  listMySignups,
  listOpenOpportunities,
  listOpportunitySignups,
  optOut,
  sendInterviewMail,
  signUp,
  streamCertificatePdf,
  updateOpportunity,
} from '../services/opportunityService.js';
import {
  pageParams,
  requireDate,
  requireEnum,
  requireNumber,
  requireObjectId,
  requireObjectIds,
  requireText,
  userIdOf,
} from '../services/peerTutor/validation.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

const requireWholeNumber = (value, field, limits) => {
  const number = requireNumber(value, field, limits);
  if (!Number.isInteger(number)) throw new AppError(`${field} must be a whole number.`, 400);
  return number;
};

const listFilters = (query) => ({
  search: String(query.q || '').trim().slice(0, 60),
  category: query.category ? requireEnum(query.category, OPPORTUNITY_CATEGORIES, 'category') : undefined,
  type: query.type ? requireEnum(query.type, OPPORTUNITY_TYPES, 'type') : undefined,
});

const opportunityType = (body) => (body.type ? requireEnum(body.type, OPPORTUNITY_TYPES, 'type') : 'paid');

const opportunityInput = (body = {}) => ({
  title: requireText(body.title, 'title', { max: 120 }),
  department: requireText(body.department, 'department', { max: 120 }),
  category: requireEnum(body.category, OPPORTUNITY_CATEGORIES, 'category'),
  description: requireText(body.description, 'description', { max: 2000 }),
  commitment: body.commitment ? requireText(body.commitment, 'commitment', { max: 160 }) : '',
  startDate: requireDate(body.startDate, 'startDate'),
  endDate: requireDate(body.endDate, 'endDate'),
  type: opportunityType(body),
  // Volunteering is unpaid: any pay sent with it is ignored and stored as 0.
  pay: opportunityType(body) === 'volunteer' ? 0 : requireWholeNumber(body.pay, 'pay', OPPORTUNITY_PAY),
  places: body.places === null || body.places === undefined || body.places === ''
    ? null
    : requireWholeNumber(body.places, 'places', { min: 1, max: 1000 }),
  status: body.status ? requireEnum(body.status, OPPORTUNITY_STATUSES, 'status') : 'open',
});

// ---- Students ----
export async function readOpenOpportunities(req, res, next) {
  try {
    return success(res, await listOpenOpportunities(userIdOf(req.user), listFilters(req.query), pageParams(req.query)));
  } catch (error) {
    return next(error);
  }
}

export async function createSignup(req, res, next) {
  try {
    const signup = await signUp(userIdOf(req.user), requireObjectId(req.params.id, 'id'));
    const mail = await sendInterviewMail(req.user, signup);
    return success(
      res,
      { ...signup, interviewMailSent: Boolean(mail) },
      'You are signed up. Check your email: you need an interview before your place is confirmed.',
      201,
    );
  } catch (error) {
    return next(error);
  }
}

export async function readMySignups(req, res, next) {
  try {
    return success(res, await listMySignups(userIdOf(req.user), pageParams(req.query)));
  } catch (error) {
    return next(error);
  }
}

export async function optOutOfSignup(req, res, next) {
  try {
    const signup = await optOut(userIdOf(req.user), requireObjectId(req.params.signupId, 'signupId'));
    return success(res, signup, 'You opted out of this opportunity.');
  } catch (error) {
    return next(error);
  }
}

export async function downloadCertificate(req, res, next) {
  try {
    const student = { _id: userIdOf(req.user), fullName: req.user.fullName };
    return streamCertificatePdf(await getCertificate(student, requireObjectId(req.params.signupId, 'signupId')), res);
  } catch (error) {
    return next(error);
  }
}

// ---- Administrator ----
export async function readAllOpportunities(req, res, next) {
  try {
    return success(res, await listAllOpportunities(listFilters(req.query), pageParams(req.query)));
  } catch (error) {
    return next(error);
  }
}

export async function addOpportunity(req, res, next) {
  try {
    return success(res, await createOpportunity(opportunityInput(req.body), userIdOf(req.user)), 'Opportunity created.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function editOpportunity(req, res, next) {
  try {
    const opportunity = await updateOpportunity(requireObjectId(req.params.id, 'id'), opportunityInput(req.body));
    return success(res, opportunity, 'Opportunity saved.');
  } catch (error) {
    return next(error);
  }
}

export async function readOpportunitySignups(req, res, next) {
  try {
    return success(res, await listOpportunitySignups(requireObjectId(req.params.id, 'id'), pageParams(req.query)));
  } catch (error) {
    return next(error);
  }
}

export async function decideOpportunityCompletions(req, res, next) {
  try {
    const result = await decideCompletions(
      requireObjectId(req.params.id, 'id'),
      requireObjectIds(req.body?.signupIds, 'signupIds'),
      requireEnum(req.body?.decision, [SIGNUP_STATUS.COMPLETED, SIGNUP_STATUS.NOT_COMPLETED], 'decision'),
      userIdOf(req.user),
    );
    return success(res, result);
  } catch (error) {
    return next(error);
  }
}
