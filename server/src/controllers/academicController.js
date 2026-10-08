import AcademicRecord, { RESULT_SEASONS } from '../models/AcademicRecord.js';
import Course from '../models/Course.js'; // req 18 (teammate) - course catalogue
import User from '../models/User.js'; // req 1 (teammate)
import { normalizeCode, sumCreditHours } from '../utils/schedule.js';
import { drawRow, ensureSpace, safeFilename, startPdf } from '../utils/pdf.js';

const STUDENT_ROLE = 'Advising Student';
const STUDENT_FIELDS = 'fullName email studentId major currentSemester gpa assignedAdvisor';

// Advising Student -> own records only ('me' or their own student ID).
// Advisor / Coordinator -> any advising student by student ID (e.g. 64-12345).
// Returns the student, or null after sending the error response.
const resolveStudent = async (req, res) => {
  const { role, id } = req.user;
  const { studentId } = req.params;
  let student;

  if (role === STUDENT_ROLE) {
    student = await User.findById(id)
      .select(STUDENT_FIELDS)
      .populate('assignedAdvisor', 'fullName email')
      .lean();
    if (studentId !== 'me' && studentId !== student?.studentId) {
      res.status(403).json({ message: 'You may view only your own academic records.' });
      return null;
    }
  } else if (studentId === 'me') {
    res.status(400).json({ message: 'Please provide the ID of an advising student.' });
    return null;
  } else {
    student = await User.findOne({ studentId, role: STUDENT_ROLE })
      .select(STUDENT_FIELDS)
      .populate('assignedAdvisor', 'fullName email')
      .lean();
  }

  if (!student) {
    res.status(404).json({ message: 'Advising student not found.' });
    return null;
  }
  return student;
};

const getEnrollments = async (student) => {
  const record = await AcademicRecord.findOne({ student: student._id }).lean();
  return record?.enrollments ?? [];
};

const byYearThenSeason = (a, b) =>
  a.academicYear.localeCompare(b.academicYear) ||
  RESULT_SEASONS.indexOf(a.season) - RESULT_SEASONS.indexOf(b.season);

const pickResult = ({ courseCode, courseName, creditHours, grade, academicYear, season }) => ({
  courseCode,
  courseName,
  creditHours,
  grade,
  academicYear,
  season,
});

const studentSummary = (student) => ({
  studentId: student.studentId,
  fullName: student.fullName,
  email: student.email,
  major: student.major,
  gpa: student.gpa,
  currentSemester: student.currentSemester,
  advisor: student.assignedAdvisor
    ? { fullName: student.assignedAdvisor.fullName, email: student.assignedAdvisor.email }
    : null,
});

// ───────────── Req 54 ─────────────
// GET /api/academic/students/:studentId/history
// Completed courses (with grades), current courses and remaining courses
export const getAcademicHistory = async (req, res) => {
  const student = await resolveStudent(req, res);
  if (!student) return;

  const enrollments = await getEnrollments(student);

  // latest passing attempt per course
  const passed = new Map();
  for (const e of [...enrollments].sort(byYearThenSeason)) {
    if (e.status === 'Passed') passed.set(normalizeCode(e.courseCode), e);
  }
  const completedCourses = [...passed.values()].sort(byYearThenSeason).map(pickResult);
  const currentCourses = enrollments
    .filter((e) => e.status === 'Current')
    .map(({ courseCode, courseName, creditHours, academicYear, season }) => ({
      courseCode,
      courseName,
      creditHours,
      academicYear,
      season,
    }));

  const takenCodes = new Set([
    ...passed.keys(),
    ...currentCourses.map((c) => normalizeCode(c.courseCode)),
  ]);
  const failedCodes = new Set(
    enrollments.filter((e) => e.status === 'Failed').map((e) => normalizeCode(e.courseCode)),
  );

  // Adjust the Course field names below if the catalogue schema (req 18) differs
  const catalogue = await Course.find({ major: { $in: [student.major, 'Common'] } })
    .sort({ recommendedSemester: 1, code: 1 })
    .lean();
  const remainingCourses = catalogue
    .filter((course) => !takenCodes.has(normalizeCode(course.code)))
    .map((course) => ({
      courseCode: course.code,
      courseName: course.name,
      creditHours: course.creditHours,
      prerequisites: course.prerequisites ?? [],
      offeringSeason: course.offeringSeason,
      recommendedSemester: course.recommendedSemester,
      previouslyFailed: failedCodes.has(normalizeCode(course.code)),
    }));

  res.json({
    student: { ...studentSummary(student), completedHours: sumCreditHours(completedCourses) },
    completedCourses,
    currentCourses,
    remainingCourses,
  });
};

// ───────────── Req 55 ─────────────
const resultsOnly = (enrollments) => enrollments.filter((e) => e.status !== 'Current');

// One section per season that has results that year (Winter, Spring, Summer, makeups)
const buildTranscriptSections = (enrollments, academicYear) => {
  const rows = resultsOnly(enrollments).filter((e) => e.academicYear === academicYear);
  return RESULT_SEASONS.map((season) => {
    const courses = rows.filter((e) => e.season === season).map(pickResult);
    return { season, courses, creditHours: sumCreditHours(courses) };
  }).filter((section) => section.courses.length > 0);
};

// Validates ?academicYear= and loads the transcript; sends the error response and returns null on failure
const loadTranscript = async (req, res) => {
  const student = await resolveStudent(req, res);
  if (!student) return null;

  const { academicYear } = req.query;
  if (typeof academicYear !== 'string' || !academicYear.trim()) {
    res.status(400).json({ message: 'Please select an academic year.' });
    return null;
  }

  const sections = buildTranscriptSections(await getEnrollments(student), academicYear.trim());
  if (sections.length === 0) {
    res.status(404).json({ message: `No results found for academic year ${academicYear}.` });
    return null;
  }
  return { student, academicYear: academicYear.trim(), sections };
};

// GET /api/academic/students/:studentId/transcript/years
// The academic years the student attended (newest first)
export const getTranscriptYears = async (req, res) => {
  const student = await resolveStudent(req, res);
  if (!student) return;

  const enrollments = resultsOnly(await getEnrollments(student));
  const academicYears = [...new Set(enrollments.map((e) => e.academicYear))].sort().reverse();
  res.json({ student: studentSummary(student), academicYears });
};

// GET /api/academic/students/:studentId/transcript?academicYear=2025-2026
export const getTranscript = async (req, res) => {
  const transcript = await loadTranscript(req, res);
  if (!transcript) return;

  res.json({
    student: studentSummary(transcript.student),
    academicYear: transcript.academicYear,
    sections: transcript.sections,
  });
};

// ───────────── Req 56 ─────────────
// GET /api/academic/students/:studentId/transcript/pdf?academicYear=2025-2026
const TRANSCRIPT_COLUMNS = [
  ['Code', 80],
  ['Course', 260],
  ['Credit hours', 80],
  ['Grade', 95],
];
const toColumns = (values) =>
  TRANSCRIPT_COLUMNS.map(([, width], i) => ({ text: values[i], width }));

export const downloadTranscriptPdf = async (req, res) => {
  const transcript = await loadTranscript(req, res);
  if (!transcript) return;

  const { student, academicYear, sections } = transcript;
  const filename = `${safeFilename(`transcript-${student.studentId}-${academicYear}`)}.pdf`;
  const doc = startPdf(res, filename);

  doc.font('Helvetica-Bold').fontSize(18).text('Academic Transcript');
  doc.font('Helvetica').fontSize(11).moveDown(0.3);
  doc.text(`${student.fullName} (${student.studentId})`);
  doc.text(`Major: ${student.major ?? '-'}    GPA: ${student.gpa ?? '-'}`);
  doc.text(`Academic year: ${academicYear}`);
  doc.moveDown();

  for (const section of sections) {
    ensureSpace(doc, 70);
    doc.font('Helvetica-Bold').fontSize(13).text(section.season);
    doc.moveDown(0.2);
    drawRow(doc, toColumns(TRANSCRIPT_COLUMNS.map(([label]) => label)), { bold: true });
    for (const c of section.courses) {
      drawRow(doc, toColumns([c.courseCode, c.courseName, c.creditHours, c.grade]));
    }
    doc.font('Helvetica-Oblique').fontSize(10).text(`Credit hours: ${section.creditHours}`);
    doc.moveDown();
  }

  doc.end();
};
