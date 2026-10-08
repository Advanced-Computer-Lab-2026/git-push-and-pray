import { offeringService } from '../services/offeringService.js';
import { success } from '../utils/apiResponse.js';

export const createOffering = async (req, res, next) => {
  try {
    const offering = await offeringService.createCourseOffering(req.body);
    return success(res, offering, 'Course offering created successfully.', 201);
  } catch (error) {
    return next(error);
  }
};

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
    return success(res, options, 'Form options retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

