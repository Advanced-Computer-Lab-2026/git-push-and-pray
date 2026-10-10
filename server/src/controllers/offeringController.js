import { offeringService } from '../services/offeringService.js';
import { success } from '../utils/apiResponse.js';

export const getOfferingFormOptions = async (req, res, next) => {
  try {
    const options = await offeringService.getFormOptions();
    return success(res, options, 'Offering form options retrieved successfully.');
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
export const getPublishedOfferings = async (req, res, next) => {
  try {
    const offerings = await offeringService.getPublishedCourseOfferings(req.query);
    return success(res, offerings, 'Published course offerings retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

export const getFormOptions = async (req, res, next) => {
  try {
    const options = await offeringService.getFormOptions();
    return success(res, options, 'Course offering options retrieved successfully.');
export const getOfferingFormOptions = async (req, res, next) => {
  try {
    const offering = await offeringService.getCourseOfferingById(req.params.id);
    return success(res, offering, 'Course offering retrieved successfully.');
  } catch (error) {
    return next(error);
  }
};

export const createOffering = async (req, res, next) => {
  try {
    const offering = await offeringService.createCourseOffering(req.body);
    return success(res, offering, 'Course offering created successfully.', 201);
  } catch (error) {
    return next(error);
  }
};

export const getFormOptions = getOfferingFormOptions;

export const updateOfferingPublication = async (req, res, next) => {
  try {
    const offering = await offeringService.setCourseOfferingPublication(
      req.params.id,
      req.body.published,
    );
    return success(res, offering, 'Course offering publication status updated successfully.');
  } catch (error) {
    return next(error);
  }
};

export const updateOffering = async (req, res, next) => {
  try {
    const offering = await offeringService.updateCourseOffering(req.params.id, req.body);
    return success(res, offering, 'Course offering updated successfully.');
export const deleteOffering = async (req, res, next) => {
  try {
    const result = await offeringService.deleteCourseOffering(req.params.id);
    return success(res, result, 'Course offering deleted successfully.');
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
export const deleteOfferingSlot = async (req, res, next) => {
  try {
    const result = await offeringService.deleteCourseOfferingSlot(
      req.params.id,
      req.params.slotId,
    );
    return success(res, result, 'Course offering slot deleted successfully.');
  } catch (error) {
    return next(error);
  }
};
