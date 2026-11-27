import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import {
  ALLOWED_COURSE_TYPES,
  ALLOWED_FACULTIES,
  ALLOWED_SEASONS,
  COURSE_CODE_PATTERN,
  COURSE_NAME_MAX_LENGTH,
  CREDIT_HOURS_MAX,
  CREDIT_HOURS_MIN,
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_BYTES,
  MAX_RETURNED_ERRORS,
  RECOMMENDED_SEMESTER_MAX,
  RECOMMENDED_SEMESTER_MIN,
  REQUIRED_CSV_COLUMNS,
} from '../constants/courseImport.js';

export function toCodeKey(code) {
  return String(code).trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeCourseCode(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

function canonicalFaculty(value) {
  const trimmed = String(value ?? '').trim();
  return ALLOWED_FACULTIES.find((item) => item.toLowerCase() === trimmed.toLowerCase()) || null;
}

// The CSV faculty/major column also sets the major the course belongs to, which draft-course
// eligibility reads (Req 70). MET courses are common to both majors.
function majorOfFaculty(faculty) {
  return faculty === 'CS' || faculty === 'DMET' ? faculty : 'All';
}

function canonicalCourseType(value) {
  const trimmed = String(value ?? '').trim().toLowerCase();
  return ALLOWED_COURSE_TYPES.includes(trimmed) ? trimmed : null;
}

function canonicalSeason(value) {
  const trimmed = String(value ?? '').trim();
  return ALLOWED_SEASONS.find((item) => item.toLowerCase() === trimmed.toLowerCase()) || null;
}

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function parsePositiveInt(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return { ok: false };
  return { ok: true, value: Number(text) };
}

function errorEntry(row, column, value, message) {
  return { row, column, value: value === undefined || value === null ? '' : String(value), message };
}

function normalizeHeaderName(header) {
  return String(header ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase();
}

const HEADER_CANONICAL = Object.fromEntries(
  REQUIRED_CSV_COLUMNS.map((name) => [name.toLowerCase(), name])
);

function isEmptyRecord(fields) {
  return !fields.some((cell) => String(cell ?? '').trim() !== '');
}

export function parseAndValidateCsv(buffer, existingCodeKeys) {
  const errors = [];

  if (!buffer || buffer.length === 0) {
    return {
      status: 400,
      message: 'The uploaded file is empty.',
      payload: emptyPayload(),
    };
  }

  if (buffer.length > MAX_IMPORT_FILE_BYTES) {
    return {
      status: 400,
      message: 'File exceeds the 2 MB limit.',
      payload: emptyPayload(),
    };
  }

  let parsed;
  try {
    parsed = parse(buffer, {
      columns: false,
      bom: true,
      trim: true,
      skip_empty_lines: false,
      relax_column_count: true,
      relax_quotes: true,
      info: true,
    });
  } catch (err) {
    return {
      status: 400,
      message: `CSV parsing error: ${err.message}`,
      payload: emptyPayload(),
    };
  }

  const rows = parsed.map((entry, index) => {
    if (Array.isArray(entry)) {
      return { fields: entry, line: index + 1 };
    }
    const fields = Array.isArray(entry?.record) ? entry.record : [];
    const line = entry?.info?.lines ?? index + 1;
    return { fields, line };
  }).filter((row) => !isEmptyRecord(row.fields));

  if (rows.length === 0) {
    return {
      status: 400,
      message: 'The uploaded file is empty.',
      payload: emptyPayload(),
    };
  }

  const headerRow = rows[0];
  const headerLine = headerRow.line;
  const rawHeaders = headerRow.fields.map((h) => String(h ?? '').replace(/^\uFEFF/, '').trim());
  const seenNormalized = new Map();

  rawHeaders.forEach((header) => {
    const normalized = normalizeHeaderName(header);
    if (!normalized) return;
    if (seenNormalized.has(normalized)) {
      errors.push(errorEntry(headerLine, header, header, 'Duplicate column header.'));
    } else {
      seenNormalized.set(normalized, header);
    }
    if (!HEADER_CANONICAL[normalized]) {
      errors.push(errorEntry(headerLine, header, header, 'Unknown column header.'));
    }
  });

  REQUIRED_CSV_COLUMNS.forEach((required) => {
    if (!seenNormalized.has(required.toLowerCase())) {
      errors.push(errorEntry(headerLine, required, '', `Missing required column "${required}".`));
    }
  });

  const dataRows = rows.slice(1);

  if (dataRows.length === 0) {
    return {
      status: 400,
      message: 'The CSV file has no data rows.',
      payload: buildPayload({ valid: false, totalRows: 0, toCreate: 0, toUpdate: 0, errors }),
    };
  }

  if (dataRows.length > MAX_IMPORT_DATA_ROWS) {
    return {
      status: 400,
      message: `CSV has ${dataRows.length} data rows; the limit is ${MAX_IMPORT_DATA_ROWS}.`,
      payload: emptyPayload(),
    };
  }

  const headerIndex = {};
  rawHeaders.forEach((header, idx) => {
    const canonical = HEADER_CANONICAL[normalizeHeaderName(header)];
    if (canonical && headerIndex[canonical] === undefined) {
      headerIndex[canonical] = idx;
    }
  });

  const cell = (fields, column) => {
    const idx = headerIndex[column];
    if (idx === undefined) return '';
    return fields[idx] ?? '';
  };

  const fileCodes = dataRows.map((row) => normalizeCourseCode(cell(row.fields, 'courseCode')));
  const fileCodeKeys = fileCodes.map((code) => toCodeKey(code)).filter(Boolean);
  const codeKeyCounts = new Map();
  fileCodeKeys.forEach((key) => codeKeyCounts.set(key, (codeKeyCounts.get(key) || 0) + 1));

  const prepared = [];
  let toCreate = 0;
  let toUpdate = 0;

  dataRows.forEach((row) => {
    const raw = {
      courseCode: cell(row.fields, 'courseCode'),
      name: cell(row.fields, 'name'),
      creditHours: cell(row.fields, 'creditHours'),
      courseType: cell(row.fields, 'courseType'),
      faculty: cell(row.fields, 'faculty'),
      recommendedSemester: cell(row.fields, 'recommendedSemester'),
      offeringSeason: cell(row.fields, 'offeringSeason'),
      prerequisites: cell(row.fields, 'prerequisites'),
    };

    const rowErrors = [];
    const code = normalizeCourseCode(raw.courseCode);

    if (isBlank(raw.courseCode)) {
      rowErrors.push(errorEntry(row.line, 'courseCode', raw.courseCode, 'Course code is required.'));
    } else if (!COURSE_CODE_PATTERN.test(code)) {
      rowErrors.push(errorEntry(
        row.line,
        'courseCode',
        raw.courseCode,
        'Invalid format. Expected a letter prefix, a space, then 3–4 digits (e.g. CSEN 301 or CHEMp 102).'
      ));
    }

    const codeKey = code ? toCodeKey(code) : '';
    if (codeKey && (codeKeyCounts.get(codeKey) || 0) > 1) {
      rowErrors.push(errorEntry(row.line, 'courseCode', raw.courseCode, 'Duplicate course code found within the CSV file.'));
    }

    if (isBlank(raw.name)) {
      rowErrors.push(errorEntry(row.line, 'name', raw.name, 'Course name is required.'));
    } else if (String(raw.name).trim().length > COURSE_NAME_MAX_LENGTH) {
      rowErrors.push(errorEntry(row.line, 'name', raw.name, `Course name exceeds maximum length of ${COURSE_NAME_MAX_LENGTH} characters.`));
    }

    const hours = parsePositiveInt(raw.creditHours);
    if (isBlank(raw.creditHours) || !hours.ok || hours.value < CREDIT_HOURS_MIN || hours.value > CREDIT_HOURS_MAX) {
      rowErrors.push(errorEntry(
        row.line,
        'creditHours',
        raw.creditHours,
        `Credit hours must be a positive integer between ${CREDIT_HOURS_MIN} and ${CREDIT_HOURS_MAX}.`
      ));
    }

    const courseType = canonicalCourseType(raw.courseType);
    if (isBlank(raw.courseType) || !courseType) {
      rowErrors.push(errorEntry(
        row.line,
        'courseType',
        raw.courseType,
        `Course type must be one of: ${ALLOWED_COURSE_TYPES.join(', ')}.`
      ));
    }

    const faculty = canonicalFaculty(raw.faculty);
    if (isBlank(raw.faculty) || !faculty) {
      rowErrors.push(errorEntry(
        row.line,
        'faculty',
        raw.faculty,
        `Faculty must be one of: ${ALLOWED_FACULTIES.join(', ')}.`
      ));
    }

    const semesterRaw = String(raw.recommendedSemester ?? '').trim();
    let recommendedSemester = null;
    const electiveAllowsBlank = courseType === 'elective' && semesterRaw === '';
    if (!electiveAllowsBlank) {
      const semester = parsePositiveInt(raw.recommendedSemester);
      if (isBlank(raw.recommendedSemester) || !semester.ok
        || semester.value < RECOMMENDED_SEMESTER_MIN
        || semester.value > RECOMMENDED_SEMESTER_MAX) {
        rowErrors.push(errorEntry(
          row.line,
          'recommendedSemester',
          raw.recommendedSemester,
          courseType === 'elective'
            ? `Recommended semester must be an integer ${RECOMMENDED_SEMESTER_MIN}–${RECOMMENDED_SEMESTER_MAX}, or blank for electives.`
            : `Recommended semester must be an integer between ${RECOMMENDED_SEMESTER_MIN} and ${RECOMMENDED_SEMESTER_MAX}.`
        ));
      } else {
        recommendedSemester = semester.value;
      }
    }

    const offeringSeason = canonicalSeason(raw.offeringSeason);
    if (isBlank(raw.offeringSeason) || !offeringSeason) {
      rowErrors.push(errorEntry(
        row.line,
        'offeringSeason',
        raw.offeringSeason,
        `Offering season must be one of: ${ALLOWED_SEASONS.join(', ')}.`
      ));
    }

    const prereqCodes = [];
    if (!isBlank(raw.prerequisites)) {
      const parts = String(raw.prerequisites)
        .split(';')
        .map((part) => normalizeCourseCode(part))
        .filter((part) => part !== '');
      const seen = new Set();
      for (const prereq of parts) {
        if (!COURSE_CODE_PATTERN.test(prereq)) {
          rowErrors.push(errorEntry(row.line, 'prerequisites', prereq, 'Prerequisite is not a valid course code.'));
        }
        if (code && toCodeKey(prereq) === codeKey) {
          rowErrors.push(errorEntry(row.line, 'prerequisites', prereq, 'Course cannot be its own prerequisite.'));
        }
        const prereqKey = toCodeKey(prereq);
        if (seen.has(prereqKey)) {
          rowErrors.push(errorEntry(row.line, 'prerequisites', prereq, 'Duplicate prerequisite found in the same cell.'));
        }
        seen.add(prereqKey);
        const inCatalogue = existingCodeKeys.has(prereqKey);
        const inFile = fileCodeKeys.includes(prereqKey);
        if (!inCatalogue && !inFile) {
          rowErrors.push(errorEntry(
            row.line,
            'prerequisites',
            prereq,
            `Prerequisite course ${prereq} does not exist in the catalogue or the current file.`
          ));
        }
        prereqCodes.push(prereq);
      }
    }

    errors.push(...rowErrors);

    if (rowErrors.length === 0 && codeKey) {
      const exists = existingCodeKeys.has(codeKey);
      if (exists) toUpdate += 1;
      else toCreate += 1;

      prepared.push({
        code,
        codeKey,
        name: String(raw.name).trim(),
        creditHours: hours.value,
        courseType,
        faculty,
        major: majorOfFaculty(faculty),
        recommendedSemester,
        offeringSeason,
        offeringSeasons: offeringSeason ? [offeringSeason] : [],
        prerequisites: prereqCodes,
      });
    }
  });

  const valid = errors.length === 0;
  return {
    status: 200,
    message: 'CSV validation complete.',
    payload: buildPayload({
      valid,
      totalRows: dataRows.length,
      toCreate: valid ? toCreate : 0,
      toUpdate: valid ? toUpdate : 0,
      errors,
    }),
    prepared: valid ? prepared : [],
  };
}

function emptyPayload() {
  return buildPayload({ valid: false, totalRows: 0, toCreate: 0, toUpdate: 0, errors: [] });
}

function buildPayload({ valid, totalRows, toCreate, toUpdate, errors }) {
  const rowsWithErrors = new Set(errors.map((item) => item.row)).size;
  return {
    valid,
    totalRows,
    toCreate,
    toUpdate,
    errors: errors.slice(0, MAX_RETURNED_ERRORS),
    totalErrors: errors.length,
    rowsWithErrors,
  };
}

function isTransactionUnsupported(err) {
  const message = err?.message || '';
  return err?.code === 20
    || /Transaction numbers are only allowed on a replica set member or mongos/i.test(message)
    || /replica set/i.test(message);
}

function isDuplicateKey(err) {
  return err?.code === 11000 || err?.code === 11001;
}

export async function applyValidatedCourses(prepared) {
  const codeKeys = prepared.map((row) => row.codeKey);
  const existing = await Course.find({ codeKey: { $in: [...codeKeys, null] } }).lean();
  const existingByKey = new Map(
    existing.map((doc) => [doc.codeKey || toCodeKey(doc.code), doc])
  );

  const operations = prepared.map((row) => {
    const found = existingByKey.get(row.codeKey);
    const fields = {
      code: row.code,
      codeKey: row.codeKey,
      name: row.name,
      creditHours: row.creditHours,
      courseType: row.courseType,
      faculty: row.faculty,
      major: row.major,
      recommendedSemester: row.recommendedSemester,
      offeringSeason: row.offeringSeason,
      offeringSeasons: row.offeringSeasons,
      prerequisites: row.prerequisites,
    };
    if (found) {
      return {
        updateOne: {
          filter: { _id: found._id },
          update: { $set: fields },
        },
      };
    }
    return { insertOne: { document: fields } };
  });

  const created = operations.filter((op) => op.insertOne).length;
  const updated = operations.filter((op) => op.updateOne).length;

  const runBulk = (session) => Course.bulkWrite(operations, session ? { session, ordered: true } : { ordered: true });

  let session;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    await runBulk(session);
    await session.commitTransaction();
  } catch (err) {
    if (session) {
      try { await session.abortTransaction(); } catch { /* ignore */ }
    }
    if (isTransactionUnsupported(err)) {
      await runBulk();
    } else if (isDuplicateKey(err)) {
      const duplicateError = new Error('A course with this code already exists.');
      duplicateError.statusCode = 409;
      throw duplicateError;
    } else {
      throw err;
    }
  } finally {
    if (session) {
      try { session.endSession(); } catch { /* ignore */ }
    }
  }

  return { created, updated, total: prepared.length };
}

export { MAX_IMPORT_FILE_BYTES };
