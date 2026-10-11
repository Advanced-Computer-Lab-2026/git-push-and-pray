import { getMandatoryCourseCandidates } from '../services/view_advisor_failed_unattended_courses_service.js';
import { success } from '../utils/apiResponse.js';

export async function getCandidates(req, res, next) {
  try {
    const result = await getMandatoryCourseCandidates(req.params.id);
    return success(res, result, 'Mandatory-course candidates retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}
