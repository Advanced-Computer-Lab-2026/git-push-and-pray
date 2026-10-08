import StudentSchedule from '../models/StudentSchedule.js'; // reqs 30/31 teammate may already own this
import User from '../models/User.js'; // req 1 (teammate)
import { DAYS } from '../models/scheduleSchemas.js';
import {
  buildWeeklySchedule,
  groupSlotsByType,
  normalizeCode,
  sumCreditHours,
  titleCase,
} from '../utils/schedule.js';
import { drawRow, ensureSpace, safeFilename, startPdf } from '../utils/pdf.js';

const NO_SCHEDULE = { message: 'You do not have a processed schedule yet.' };

const findProcessedSchedule = (studentId) =>
  StudentSchedule.findOne({ student: studentId, status: 'Processed' })
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();

// GET /api/schedules/me
// The student's processed schedule: registered courses + weekly calendar (used by reqs 33 and 49)
export const getMySchedule = async (req, res) => {
  const schedule = await findProcessedSchedule(req.user.id);
  if (!schedule) return res.status(404).json(NO_SCHEDULE);

  res.json({
    term: schedule.term,
    groupNumber: schedule.groupNumber ?? null,
    totalCreditHours: sumCreditHours(schedule.courses),
    courses: schedule.courses.map(({ courseCode, courseName, creditHours }) => ({
      courseCode,
      courseName,
      creditHours,
    })),
    week: buildWeeklySchedule(schedule.courses),
  });
};

// ───────────── Req 33 ─────────────
// GET /api/schedules/me/courses/:courseCode
// Assigned lecture, tutorial and lab details of one registered course
export const getMyCourseDetails = async (req, res) => {
  const schedule = await findProcessedSchedule(req.user.id);
  if (!schedule) return res.status(404).json(NO_SCHEDULE);

  const wanted = normalizeCode(req.params.courseCode);
  const course = schedule.courses.find((c) => normalizeCode(c.courseCode) === wanted);
  if (!course) {
    return res
      .status(404)
      .json({ message: `${req.params.courseCode} is not one of your registered courses.` });
  }

  const { lecture, tutorial, lab } = groupSlotsByType(course.slots);
  res.json({
    term: schedule.term,
    course: {
      courseCode: course.courseCode,
      courseName: course.courseName,
      creditHours: course.creditHours,
    },
    lecture,
    tutorial,
    lab,
  });
};

// ───────────── Req 49 ─────────────
// GET /api/schedules/me/download  ->  PDF of the processed schedule
// (printing is done in the browser with window.print())
const COLUMNS = [
  ['Time', 85],
  ['Code', 70],
  ['Course', 130],
  ['Type', 55],
  ['Group', 40],
  ['Room', 60],
  ['Instructor', 75],
];
const toColumns = (values) => COLUMNS.map(([, width], i) => ({ text: values[i], width }));

export const downloadMySchedule = async (req, res) => {
  const [schedule, user] = await Promise.all([
    findProcessedSchedule(req.user.id),
    User.findById(req.user.id).select('fullName studentId').lean(),
  ]);
  if (!schedule) return res.status(404).json(NO_SCHEDULE);

  const week = buildWeeklySchedule(schedule.courses);
  const { academicYear, season } = schedule.term;
  const filename = `${safeFilename(`schedule-${user?.studentId ?? 'me'}-${academicYear}-${season}`)}.pdf`;
  const doc = startPdf(res, filename);

  doc.font('Helvetica-Bold').fontSize(18).text('Weekly Schedule');
  doc.font('Helvetica').fontSize(11).moveDown(0.3);
  if (user) doc.text(`${user.fullName}${user.studentId ? ` (${user.studentId})` : ''}`);
  doc.text(
    `${season} ${academicYear}${schedule.groupNumber ? ` - Group ${schedule.groupNumber}` : ''}`,
  );
  doc.text(`Total credit hours: ${sumCreditHours(schedule.courses)}`);
  doc.moveDown();

  for (const day of DAYS) {
    const entries = week[day];
    ensureSpace(doc, 60);
    doc.font('Helvetica-Bold').fontSize(13).text(day);
    doc.moveDown(0.2);
    if (entries.length === 0) {
      doc.font('Helvetica-Oblique').fontSize(10).text('Day off');
    } else {
      drawRow(doc, toColumns(COLUMNS.map(([label]) => label)), { bold: true });
      for (const e of entries) {
        drawRow(
          doc,
          toColumns([
            `${e.startTime} - ${e.endTime}`,
            e.courseCode,
            e.courseName,
            titleCase(e.type),
            e.groupNumber,
            e.room,
            e.instructor,
          ]),
        );
      }
    }
    doc.moveDown();
  }

  doc.end();
};
