import { offeringService } from '../services/offeringService.js';
import { success } from '../utils/apiResponse.js';

export const updateOffering = async (req, res, next) => {
  try {
    const offering = await offeringService.updateCourseOffering(req.params.id, req.body);
    return success(res, offering, 'Course offering updated successfully.');
  } catch (error) {
    return next(error);
  }
};

export const updateOfferingSlot = async (req, res, next) => {
  try {
    const offering = await offeringService.updateCourseOfferingSlot(
      req.params.id,
      req.params.slotId,
      req.body,
    );
    return success(res, offering, 'Course offering slot updated successfully.');
  } catch (error) {
    return next(error);
  }
};
