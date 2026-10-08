import Course from '../models/Course.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import { applyValidatedCourses, parseAndValidateCsv, toCodeKey } from '../services/courseImportService.js';

async function existingCodeKeySet() {
  const courses = await Course.find({}, 'code codeKey').lean();
  return new Set(courses.map((course) => course.codeKey || toCodeKey(course.code)));
}

function fileRejected(req, res) {
  if (!req.file) {
    return errorResponse(res, 'No CSV file uploaded. Use multipart field "file".', 400);
  }
  const original = String(req.file.originalname || '').toLowerCase();
  if (!original.endsWith('.csv')) {
    return errorResponse(res, 'Only .csv files are accepted.', 400);
  }
  return null;
}

export async function validateCourseImport(req, res, next) {
  try {
    const rejected = fileRejected(req, res);
    if (rejected) return rejected;

    const existing = await existingCodeKeySet();
    const result = parseAndValidateCsv(req.file.buffer, existing);
    if (result.status !== 200) {
      return errorResponse(res, result.message, result.status, result.payload);
    }
    return success(res, result.payload, result.message);
  } catch (err) {
    return next(err);
  }
}

export async function importCourses(req, res, next) {
  try {
    const rejected = fileRejected(req, res);
    if (rejected) return rejected;

    const existing = await existingCodeKeySet();
    const result = parseAndValidateCsv(req.file.buffer, existing);
    if (result.status !== 200) {
      return errorResponse(res, result.message, result.status, result.payload);
    }
    if (!result.payload.valid) {
      return errorResponse(res, 'CSV contains errors. No courses were imported.', 422, result.payload);
    }

    const stats = await applyValidatedCourses(result.prepared);
    return success(res, stats, 'Courses imported successfully.');
  } catch (err) {
    if (err.statusCode) {
      return errorResponse(res, err.message, err.statusCode);
    }
    return next(err);
  }
}
