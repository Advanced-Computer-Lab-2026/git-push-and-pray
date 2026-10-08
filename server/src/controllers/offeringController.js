import { offeringService } from '../services/offeringService.js';
import { success } from '../utils/apiResponse.js';

export const deleteOffering = async (req, res, next) => {
  try {
    const deleted = await offeringService.deleteCourseOffering(req.params.id);
    return success(res, deleted, 'Course offering deleted successfully.');
  } catch (error) {
    return next(error);
  }
};

export const deleteOfferingSlot = async (req, res, next) => {
  try {
    const deleted = await offeringService.deleteCourseOfferingSlot(
      req.params.id,
      req.params.slotId,
    );
    return success(res, deleted, 'Course offering slot deleted successfully.');
  } catch (error) {
    return next(error);
  }
};
