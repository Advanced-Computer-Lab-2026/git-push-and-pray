import { parse } from 'csv-parse/sync';
import Course from '../models/Course.js';
import { success, errorResponse } from '../utils/apiResponse.js';

const ALLOWED_FACULTIES = ['CS', 'DMET', 'MET'];
const ALLOWED_COURSE_TYPES = ['core', 'elective', 'huma'];
const ALLOWED_SEASONS = ['Winter', 'Spring', 'Summer'];
const CODE_REGEX = /^[a-zA-Z]+ \d{3,4}$/;

/**
 * Validates a single row of CSV data.
 * Returns { valid: boolean, errors: Array<{ column, value, message }> }
 */
function validateRow(row, rowIndex, allCodesInFile, existingCourseCodes) {
  const errors = [];
  const {
    courseCode,
    name,
    creditHours,
    courseType,
    faculty,
    recommendedSemester,
    offeringSeason,
    prerequisites,
  } = row;

  // 1. courseCode: Required, Format, Uniqueness in file
  if (!courseCode || !courseCode.trim()) {
    errors.push({ column: 'courseCode', value: courseCode, message: 'Course code is required.' });
  } else {
    const cleanCode = courseCode.trim();
    if (!CODE_REGEX.test(cleanCode)) {
      errors.push({ column: 'courseCode', value: cleanCode, message: 'Invalid format. Expected "PREFIX 123" (e.g., CSEN 101).' });
    }
    if (allCodesInFile.filter(c => c.toUpperCase() === cleanCode.toUpperCase()).length > 1) {
      errors.push({ column: 'courseCode', value: cleanCode, message: 'Duplicate course code found within the CSV file.' });
    }
  }

  // 2. name: Required, Max 120 chars
  if (!name || !name.trim()) {
    errors.push({ column: 'name', value: name, message: 'Course name is required.' });
  } else if (name.trim().length > 120) {
    errors.push({ column: 'name', value: name, message: 'Course name exceeds maximum length of 120 characters.' });
  }

  // 3. creditHours: Required, Positive Integer 1-10
  const ch = parseInt(creditHours);
  if (isNaN(ch) || ch < 1 || ch > 10) {
    errors.push({ column: 'creditHours', value: creditHours, message: 'Credit hours must be a positive integer between 1 and 10.' });
  }

  // 4. courseType: Required, Enum (core|elective|huma)
  const type = (courseType || '').trim().toLowerCase();
  if (!ALLOWED_COURSE_TYPES.includes(type)) {
    errors.push({ column: 'courseType', value: courseType, message `Course type must be one of: ${ALLOWED_COURSE_TYPES.join(', ')}.` });
  }

  // 5. faculty: Required, Enum
  const fac = (faculty || '').trim().toUpperCase();
  if (!ALLOWED_FACULTIES.includes(fac)) {
    errors.push({ column: 'faculty', value: faculty, message `Faculty must be one of: ${ALLOWED_FACULTIES.join(', ')}.` });
  }

  // 6. recommendedSemester: Required (1-10)
  const sem = parseInt(recommendedSemester);
  if (isNaN(sem) || sem < 1 || sem > 10) {
    errors.push({ column: 'recommendedSemester', value: recommendedSemester, message: 'Recommended semester must be an integer between 1 and 10.' });
  }

  // 7. offeringSeason: Required, Enum
  const season = (offeringSeason || '').trim();
  const seasonMatch = ALLOWED_SEASONS.find(s => s.toLowerCase() === season.toLowerCase());
  if (!seasonMatch) {
    errors.push({ column: 'offeringSeason', value: offeringSeason, message `Offering season must be one of: ${ALLOWED_SEASONS.join(', ')}.` });
  }

  // 8. prerequisites: Optional, Semicolon separated, exist in DB or File, no self-ref
  if (prerequisites && prerequisites.trim()) {
    const prereqs = prerequisites.split(';').map(p => p.trim()).filter(p => p !== '');
    const cleanCode = (courseCode || '').trim().toUpperCase();

    const seenPrereqs = new Set();
    for (const p of prereqs) {
      const pUpper = p.toUpperCase();
      if (pUpper === cleanCode) {
        errors.push({ column: 'prerequisites', value: p, message: 'Course cannot be its own prerequisite.' });
      }
      if (seenPrereqs.has(pUpper)) {
        errors.push({ column: 'prerequisites', value: p, message: 'Duplicate prerequisite found in the same cell.' });
      }
      seenPrereqs.add(pUpper);

      const existsInDB = existingCourseCodes.has(pUpper);
      const existsInFile = allCodesInFile.some(c => c.toUpperCase() === pUpper);
      if (!existsInDB && !existsInFile) {
        errors.push({ column: 'prerequisites', value: p, message `Prerequisite course ${p} does not exist in the catalogue or the current file.` });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors: errors.map(e => ({ ...e, row: rowIndex })),
  };
}

export async function validateCourseImport(req, res) {
  try {
    if (!req.file) {
      return errorResponse(res, 'No CSV file uploaded.', 400);
    }

    const records = parse(req.file.buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });

    const totalRows = records.length;
    const allCodesInFile = records.map(r => r.courseCode || '').filter(c => c !== '');
    const existingCourses = await Course.find({}, 'code');
    const existingCourseCodes = new Set(existingCourses.map(c => c.code.toUpperCase()));

    const allErrors = [];
    let toCreate = 0;
    let toUpdate = 0;

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const result = validateRow(row, i + 2, allCodesInFile, existingCourseCodes);
      if (!result.valid) {
        allErrors.push(...result.errors);
      } else {
        const code = (row.courseCode || '').trim().toUpperCase();
        if (existingCourseCodes.has(code)) {
          toUpdate++;
        } else {
          toCreate++;
        }
      }
    }

    return success(res, {
      valid: allErrors.length === 0,
      totalRows,
      toCreate,
      toUpdate,
      errors: allErrors.slice(0, 200),
      totalErrors: allErrors.length,
    }, 'CSV validation complete.');
  } catch (err) {
    return errorResponse(res, `CSV parsing error: ${err.message}`, 400);
  }
}

export async function importCourses(req, res) {
  try {
    if (!req.file) {
      return errorResponse(res, 'No CSV file uploaded.', 400);
    }

    const records = parse(req.file.buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });

    const allCodesInFile = records.map(r => r.courseCode || '').filter(c => c !== '');
    const existingCourses = await Course.find({}, 'code');
    const existingCourseCodes = new Set(existingCourses.map(c => c.code.toUpperCase()));

    const allErrors = [];
    for (let i = 0; i < records.length; i++) {
      const result = validateRow(records[i], i + 2, allCodesInFile, existingCourseCodes);
      if (!result.valid) allErrors.push(...result.errors);
    }

    if (allErrors.length > 0) {
      return errorResponse(res, 'CSV contains errors. No courses were imported.', 422, { errors: allErrors });
    }

    // Atomic update using bulkWrite
    const operations = records.map(row => {
      const cleanCode = row.courseCode.trim().toUpperCase();
      const seasonMatch = ALLOWED_SEASONS.find(s => s.toLowerCase() === (row.offeringSeason || '').trim().toLowerCase());

      return {
        updateOne: {
          filter: { code: cleanCode },
          update: {
            $set: {
              name: row.name.trim(),
              creditHours: parseInt(row.creditHours),
              courseType: (row.courseType || '').trim().toLowerCase(),
              faculty: (row.faculty || '').trim().toUpperCase(),
              recommendedSemester: parseInt(row.recommendedSemester),
              offeringSeasons: [seasonMatch],
              // Prereqs are handled separately because they need IDs
            }
          },
          upsert: true
        }
      };
    });

    const bulkResult = await Course.bulkWrite(operations);

    // Now handle prerequisites (Pass 2)
    for (const row of records) {
      const cleanCode = row.courseCode.trim().toUpperCase();
      if (row.prerequisites && row.prerequisites.trim()) {
        const prereqCodes = row.prerequisites.split(';').map(p => p.trim().toUpperCase()).filter(p => p !== '');
        const prereqIds = [];
        for (const pCode of prereqCodes) {
          const pCourse = await Course.findOne({ code: pCode });
          if (pCourse) prereqIds.push(pCourse._id);
        }
        await Course.updateOne({ code: cleanCode }, { $set: { prerequisites: prereqIds } });
      } else {
        await Course.updateOne({ code: cleanCode }, { $set: { prerequisites: [] } });
      }
    }

    return success(res, {
      created: bulkResult.upsertedCount,
      updated: bulkResult.modifiedCount,
      total: records.length,
    }, 'Courses imported successfully.');
  } catch (err) {
    return errorResponse(res, `Import failed: ${err.message}`, 500);
  }
}
