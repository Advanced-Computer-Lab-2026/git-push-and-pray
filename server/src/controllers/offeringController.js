import { offeringService } from '../services/offeringService.js';
import { success } from '../utils/apiResponse.js';

export const getOfferings = async (req, res, next) => {
  try {
    const offerings = await offeringService.getCourseOfferings(req.query);
    return success(res, offerings, 'Course offerings retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

export const getOfferingById = async (req, res, next) => {
  try {
    const offering = await offeringService.getCourseOfferingById(req.params.id);
    return success(res, offering, 'Course offering retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

export const getFormOptions = async (req, res, next) => {
  try {
    const options = await offeringService.getFormOptions();
    return success(res, options, 'Course offering options retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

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
