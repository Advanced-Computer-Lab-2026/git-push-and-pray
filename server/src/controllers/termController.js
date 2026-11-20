import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import { processCompletedTermProbationWarnings } from '../services/probationWarningService.js';

const TERM_STATUSES = ['Upcoming', 'Active', 'Completed'];
const invalidStatus = (status) =>
  status !== undefined && !TERM_STATUSES.includes(status)
    ? `Status must be one of: ${TERM_STATUSES.join(', ')}.`
    : null;

async function dispatchProbationWarnings(term) {
  if (term.status !== 'Completed') return null;

  try {
    const result = await processCompletedTermProbationWarnings(term._id);
    const failures = result.warnings.filter((warning) => warning.reason);
    if (failures.length) {
      console.error('[Req 118] Probation warning email dispatch had failures:', failures);
    }
    return failures.length > 0;
  } catch (dispatchError) {
    console.error('[Req 118] Failed to evaluate probation warnings:', dispatchError);
    return true;
  }
}

function validateTermDates(dates) {
  if (!dates) return 'Term dates object is required.';
  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline } = dates;
  if (!termStart || !termEnd || !teachingStart || !teachingEnd || !advisingDeadline || !normalSwapDeadline) {
    return 'All 6 dates (termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline) are required.';
  }

  const tStart = new Date(termStart).getTime();
  const tEnd = new Date(termEnd).getTime();
  const teachStart = new Date(teachingStart).getTime();
  const teachEnd = new Date(teachingEnd).getTime();
  const advDead = new Date(advisingDeadline).getTime();
  const swapDead = new Date(normalSwapDeadline).getTime();

  if (isNaN(tStart) || isNaN(tEnd) || isNaN(teachStart) || isNaN(teachEnd) || isNaN(advDead) || isNaN(swapDead)) {
    return 'One or more provided dates are invalid.';
  }

  if (tStart >= tEnd) {
    return 'Term Start date must be before Term End date.';
  }
  if (teachStart < tStart || teachEnd > tEnd || teachStart >= teachEnd) {
    return 'Teaching period must be within the term dates (Term Start <= Teaching Start < Teaching End <= Term End).';
  }
  if (advDead < tStart || advDead > tEnd) {
    return 'Advising deadline must be within the term dates.';
  }
  if (swapDead < tStart || swapDead > tEnd) {
    return 'Normal student whole-schedule-swap deadline must be within the term dates.';
  }

  return null;
}

// Req 16.0: Create an academic term and define its registration and advising-season dates
export async function createTerm(req, res) {
  try {
    const { academicYear, season, dates, status } = req.body;

    if (!academicYear || !season) {
      return errorResponse(res, 'Academic year and season are required.', 400);
    }
    if (invalidStatus(status)) {
      return errorResponse(res, invalidStatus(status), 400);
    }

    const dateValidationError = validateTermDates(dates);
    if (dateValidationError) {
      return errorResponse(res, dateValidationError, 400);
    }

    const existingTerm = await AcademicTerm.findOne({ academicYear, season });
    if (existingTerm) {
      return errorResponse(res, `Academic term ${season} ${academicYear} already exists.`, 409);
    }

    const newTerm = await AcademicTerm.create({
      academicYear,
      season,
      dates,
      status: status || 'Upcoming',
    });

    const mailWarning = await dispatchProbationWarnings(newTerm);
    if (mailWarning !== null) {
      return res.status(201).json({
        success: true,
        message: 'Academic term created successfully.',
        data: newTerm,
        mailWarning,
      });
    }
    return success(res, newTerm, 'Academic term created successfully.', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to create academic term.', 500);
  }
}

// Req 16.0 / 17.0: List all academic terms
export async function getTerms(req, res) {
  try {
    const { academicYear, season, status } = req.query;
    const filter = {};
    if (academicYear) filter.academicYear = academicYear;
    if (season) filter.season = season;
    if (status) filter.status = status;

    const terms = await AcademicTerm.find(filter).sort({ 'dates.termStart': -1 });
    return success(res, terms, 'Academic terms retrieved successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to fetch academic terms.', 500);
  }
}

// Req 16.0 / 17.0: Get single academic term by ID
export async function getTermById(req, res) {
  try {
    const term = await AcademicTerm.findById(req.params.id);
    if (!term) {
      return errorResponse(res, 'Academic term not found.', 404);
    }
    return success(res, term, 'Academic term retrieved successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to fetch academic term.', 500);
  }
}

// Req 17.0: Update an academic term and its registration and advising-season dates
export async function updateTerm(req, res) {
  try {
    const { academicYear, season, dates, status } = req.body;

    const term = await AcademicTerm.findById(req.params.id);
    if (!term) {
      return errorResponse(res, 'Academic term not found.', 404);
    }

    if (invalidStatus(status)) {
      return errorResponse(res, invalidStatus(status), 400);
    }

    if (dates) {
      const dateValidationError = validateTermDates(dates);
      if (dateValidationError) {
        return errorResponse(res, dateValidationError, 400);
      }
      term.dates = dates;
    }

    if (academicYear) term.academicYear = academicYear;
    if (season) term.season = season;
    if (status) term.status = status;

    if (academicYear || season) {
      const duplicate = await AcademicTerm.findOne({
        _id: { $ne: req.params.id },
        academicYear: term.academicYear,
        season: term.season,
      });
      if (duplicate) {
        return errorResponse(res, `Another term for ${term.season} ${term.academicYear} already exists.`, 409);
      }
    }

    await term.save();
    const mailWarning = await dispatchProbationWarnings(term);
    if (mailWarning !== null) {
      return res.status(200).json({
        success: true,
        message: 'Academic term updated successfully.',
        data: term,
        mailWarning,
      });
    }
    return success(res, term, 'Academic term updated successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to update academic term.', 500);
  }
}

// Delete academic term
export async function deleteTerm(req, res) {
  try {
    const [hasOfferings, hasTemplates, hasSchedules] = await Promise.all([
      CourseOffering.exists({ term: req.params.id }),
      ScheduleTemplate.exists({ term: req.params.id }),
      StudentSchedule.exists({ termId: req.params.id }),
    ]);
    if (hasOfferings || hasTemplates || hasSchedules) {
      return errorResponse(
        res,
        'This term has course offerings, schedule templates or student schedules and cannot be deleted.',
        409,
      );
    }

    const term = await AcademicTerm.findByIdAndDelete(req.params.id);
    if (!term) {
      return errorResponse(res, 'Academic term not found.', 404);
    }
    return success(res, { id: req.params.id }, 'Academic term deleted successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to delete academic term.', 500);
  }
}
