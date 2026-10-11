import PDFDocument from 'pdfkit';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import Enrollment from '../models/Enrollment.js';
import { canViewStudent } from '../utils/access.js';
import { success, errorResponse } from '../utils/apiResponse.js';
import { buildTranscript } from '../utils/transcript.js';

/**
 * Resolves viewer and checks access permission against the target student.
 */
async function checkTranscriptAccess(req, res, studentId) {
  if (!req.user) {
    return { error: errorResponse(res, 'Authentication required.', 401) };
  }

  const viewerId = req.user.id || req.user._id;
  let viewer = viewerId ? await User.findById(viewerId).select('role fullName') : null;
  if (!viewer && req.user.role) {
    viewer = req.user;
  }
  if (!viewer) {
    return { error: errorResponse(res, 'Logged-in user not found.', 401) };
  }

  const targetUser = await User.findById(studentId).select('role fullName');
  if (!targetUser) {
    return { error: errorResponse(res, 'Student not found.', 404) };
  }

  const targetProfile = await StudentProfile.findOne({ user: studentId });
  if (!targetProfile) {
    return { error: errorResponse(res, 'Student profile not found.', 404) };
  }

  if (!canViewStudent(viewer, targetUser)) {
    return { error: errorResponse(res, 'You are not allowed to view this student\'s transcript.', 403) };
  }

  return { viewer, targetUser, targetProfile };
}

/**
 * GET /students/:studentId/transcript-years
 * Returns a sorted list of distinct academicYear values for completed or registered enrollments.
 */
export async function getTranscriptYears(req, res) {
  try {
    const { studentId } = req.params;
    const access = await checkTranscriptAccess(req, res, studentId);
    if (access.error) return;

    const enrollments = (
      await Enrollment.find({
        student: studentId,
        status: { $in: ['completed', 'registered'] },
      }).populate('term', 'academicYear')
    ).filter((e) => e.term && e.term.academicYear);

    const yearsSet = new Set(enrollments.map((e) => e.term.academicYear));
    const sortedYears = Array.from(yearsSet).sort((a, b) => a.localeCompare(b));

    return success(res, sortedYears, 'Transcript years retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve transcript years.', 500);
  }
}

/**
 * GET /students/:studentId/transcript?year=2025/2026
 * Returns completed enrollments for that academic year grouped by season.
 */
export async function getTranscript(req, res) {
  try {
    const { studentId } = req.params;
    const { year } = req.query;

    if (!year) {
      return errorResponse(res, 'Academic year is required.', 400);
    }

    const access = await checkTranscriptAccess(req, res, studentId);
    if (access.error) return;

    const seasonGroups = await buildTranscript(studentId, year);
    if (!seasonGroups || seasonGroups.length === 0) {
      return errorResponse(res, 'No completed results found for this academic year.', 404);
    }

    return success(res, seasonGroups, 'Transcript retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve transcript.', 500);
  }
}

/**
 * GET /students/:studentId/transcript/pdf?year=2025/2026
 * Generates and downloads the transcript as a PDF.
 */
export async function downloadTranscriptPdf(req, res) {
  try {
    const { studentId } = req.params;
    const { year } = req.query;

    if (!year) {
      return errorResponse(res, 'Academic year is required.', 400);
    }

    const access = await checkTranscriptAccess(req, res, studentId);
    if (access.error) return;

    const { targetProfile } = access;
    const seasonGroups = await buildTranscript(studentId, year);
    if (!seasonGroups || seasonGroups.length === 0) {
      return errorResponse(res, 'No completed results found for this academic year.', 404);
    }

    const displayStudentId = targetProfile.studentId || studentId;
    const displayMajor = targetProfile.major || 'N/A';
    const safeYear = year.replace(/\//g, '-');
    const filename = `transcript-${displayStudentId}-${safeYear}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);

    doc.fontSize(20).font('Helvetica-Bold').text('Academic Transcript', { align: 'center' });
    doc.moveDown(1);

    doc.fontSize(11).font('Helvetica');
    doc.text(`Student ID: ${displayStudentId}`);
    doc.text(`Major: ${displayMajor}`);
    doc.text(`Academic Year: ${year}`);
    doc.moveDown(1.5);

    for (const section of seasonGroups) {
      doc.fontSize(14).font('Helvetica-Bold').text(section.season);
      doc.moveDown(0.5);

      const startX = 50;
      let currentY = doc.y;

      doc.fontSize(10).font('Helvetica-Bold');
      doc.text('Code', startX, currentY, { width: 90 });
      doc.text('Course Name', startX + 90, currentY, { width: 230 });
      doc.text('Credit Hours', startX + 320, currentY, { width: 90 });
      doc.text('Grade', startX + 410, currentY, { width: 80 });

      currentY += 15;
      doc.moveTo(startX, currentY).lineTo(startX + 490, currentY).stroke('#cccccc');
      currentY += 5;

      doc.font('Helvetica');
      for (const course of section.courses) {
        if (currentY > doc.page.height - 70) {
          doc.addPage();
          currentY = 50;
        }
        doc.text(course.code, startX, currentY, { width: 90 });
        doc.text(course.name, startX + 90, currentY, { width: 230 });
        doc.text(String(course.creditHours), startX + 320, currentY, { width: 90 });
        doc.text(course.grade || '-', startX + 410, currentY, { width: 80 });

        currentY += 18;
      }

      doc.y = currentY + 10;
      doc.moveDown(1);
    }

    doc.end();
  } catch (err) {
    if (!res.headersSent) {
      return errorResponse(res, err.message || 'Failed to download transcript PDF.', 500);
    }
  }
}

