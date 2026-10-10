import { courseCatalogService } from '../services/courseCatalogService.js';
import { success } from '../utils/apiResponse.js';

export async function getCourses(req, res, next) {
  try {
    const courses = await courseCatalogService.getCourses(req.query);
    return success(res, courses, 'Courses retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function getCourseById(req, res, next) {
  try {
    const course = await courseCatalogService.getCourseById(req.params.id);
    return success(res, course, 'Course retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function createCourse(req, res, next) {
  try {
    const course = await courseCatalogService.createCourse(req.body);
    return success(res, course, 'Course created successfully.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateCourse(req, res, next) {
  try {
    const course = await courseCatalogService.updateCourse(req.params.id, req.body);
    return success(res, course, 'Course updated successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function deleteCourse(req, res, next) {
  try {
    const result = await courseCatalogService.deleteCourse(req.params.id);
    return success(res, result, 'Course deleted successfully.');
  } catch (error) {
    return next(error);
  }
}

export { validateCourseImport, importCourses } from './courseImportController.js';
