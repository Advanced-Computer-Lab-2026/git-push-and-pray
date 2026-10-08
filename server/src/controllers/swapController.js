import StudentSchedule from '../models/StudentSchedule.js';
import StandardScheduleGroup from '../models/StandardScheduleGroup.js';
import { buildWeeklySchedule } from '../utils/schedule.js';

// ───────────── Req 34 ─────────────
// GET /api/swaps/eligible-groups
// Standard schedule groups (same term) whose course-code set EXACTLY matches the student's
// registered subjects (no extra and no missing subject), with each group's full weekly schedule.
export const getEligibleSwapGroups = async (req, res) => {
  const schedule = await StudentSchedule.findOne({ student: req.user.id, status: 'Processed' })
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();
  if (!schedule) {
    return res.status(404).json({ message: 'You do not have a processed schedule yet.' });
  }
  if (!schedule.groupNumber) {
    return res
      .status(409)
      .json({ message: 'Your schedule is not linked to a standard schedule group.' });
  }

  const { term, groupNumber } = schedule;
  const registeredCodes = [...new Set(schedule.courses.map((c) => c.courseCode.trim()))];

  const groups = await StandardScheduleGroup.find({
    'term.academicYear': term.academicYear,
    'term.season': term.season,
    published: true,
    groupNumber: { $ne: groupNumber }, // a student cannot swap into their own group
    // exact set equality between the group's course codes and the student's course codes
    $expr: { $setEquals: ['$courses.courseCode', { $literal: registeredCodes }] },
  })
    .collation({ locale: 'en', numericOrdering: true }) // group 2 before group 10
    .sort({ groupNumber: 1 })
    .lean();

  res.json({
    term,
    currentGroup: { groupNumber, week: buildWeeklySchedule(schedule.courses) },
    eligibleGroups: groups.map((group) => ({
      groupNumber: group.groupNumber,
      major: group.major,
      semester: group.semester,
      week: buildWeeklySchedule(group.courses),
    })),
  });
};
