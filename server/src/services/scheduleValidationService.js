import '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { CREDIT_LIMITS } from '../constants/scheduleStatus.js';
import { hydratePrerequisites } from './courseCatalogService.js';
import { getMandatoryCourseCandidates } from './view_advisor_failed_unattended_courses_service.js';
import { getDraftCreditAllowance, settledCompanionIds } from './mandatoryCourseSelectionService.js';
import { assertCompanionLimits } from '../utils/bachelorProjectRules.js';
import { loadCompletedResults } from '../utils/transcript.js';

// Req 79: every problem of a draft schedule, grouped by type. `blocking` issues stop "Ready for Student Review".
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

export const ISSUE_TYPES = Object.freeze([
  { type: 'missing_mandatory', label: 'Missing mandatory courses' },
  { type: 'missing_slots', label: 'Missing required lecture/tutorial/lab slots' },
  { type: 'unmet_prerequisite', label: 'Unmet prerequisites' },
  { type: 'unpublished_offering', label: 'Unpublished offerings' },
  { type: 'clash', label: 'Timetable clashes' },
  { type: 'capacity', label: 'Capacity problems' },
  { type: 'credit_hours', label: 'Credit hours' },
]);

const minutes = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
};
const overlaps = (a, b) =>
  a.day === b.day &&
  minutes(a.startTime) < minutes(b.endTime) &&
  minutes(b.startTime) < minutes(a.endTime);

const slotInfo = (slot) => ({
  id: String(slot._id),
  type: slot.componentType,
  groupNumber: slot.groupNumber,
  day: slot.day,
  startTime: slot.startTime,
  endTime: slot.endTime,
});
const slotText = (code, slot) => `${code} ${slot.componentType} (${slot.day} ${slot.startTime}–${slot.endTime})`;

/**
 * @param {{schedule: object, profile: object, user: object}} input - lean documents
 */
export async function validateSchedule({ schedule, profile, user }) {
  const issues = [];
  const add = (type, message, { blocking = true, entry = null, slot = null } = {}) =>
    issues.push({
      type,
      blocking,
      offeringId: entry ? String(entry.offeringId) : null,
      courseCode: entry?.code ?? null,
      courseName: entry?.name ?? null,
      slot: slot ? slotInfo(slot) : null,
      message,
    });

  const entries = schedule.entries || [];
  const offerings = await CourseOffering.find({ _id: { $in: entries.map((entry) => entry.courseOffering) } })
    .populate('course', 'code name creditHours courseType prerequisites')
    .lean();
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));

  const rows = entries.map((entry) => {
    const offering = offeringById.get(String(entry.courseOffering)) || null;
    const held = new Set((entry.assignedSlots || []).map(String));
    return {
      offering,
      course: offering?.course || null,
      offeringId: entry.courseOffering,
      code: offering?.course?.code ?? 'Unknown course',
      name: offering?.course?.name ?? '',
      held,
      heldSlots: (offering?.slots || []).filter((slot) => held.has(String(slot._id))),
    };
  });

  // Mandatory courses (failed / unattended) that are not in the draft.
  const { mandatoryCourseCandidates } = await getMandatoryCourseCandidates(String(profile._id));
  const draftCourseIds = new Set(rows.map((row) => String(row.course?._id)));
  for (const course of mandatoryCourseCandidates) {
    if (!draftCourseIds.has(String(course._id))) {
      add(
        'missing_mandatory',
        `Mandatory course ${course.code} (${(course.mandatoryReasons || []).join(' / ')}) is not in the draft schedule.`,
        { entry: { offeringId: null, code: course.code, name: course.name } },
      );
    }
  }

  // Prerequisites must have been passed.
  const results = await loadCompletedResults(String(user._id));
  const passed = new Set(results.filter((result) => result.passed).map((result) => String(result.course._id)));
  const withPrerequisites = await hydratePrerequisites(rows.map((row) => row.course).filter(Boolean).map((c) => ({ ...c })));
  const prerequisitesByCourse = new Map(withPrerequisites.map((course) => [String(course._id), course.prerequisites]));

  for (const row of rows) {
    if (!row.offering) {
      add('unpublished_offering', 'The course offering no longer exists.', { entry: row });
      continue;
    }
    if (!row.offering.published) {
      add('unpublished_offering', `The offering of ${row.code} is not published.`, { entry: row });
    }

    for (const prerequisite of prerequisitesByCourse.get(String(row.course?._id)) || []) {
      if (!passed.has(String(prerequisite._id))) {
        add('unmet_prerequisite', `${row.code} requires ${prerequisite.code}, which the student has not passed.`, { entry: row });
      }
    }

    // Every slot type the offering teaches needs an assigned slot.
    for (const type of SLOT_TYPES) {
      const offered = row.offering.slots.some((slot) => slot.componentType === type);
      if (offered && !row.heldSlots.some((slot) => slot.componentType === type)) {
        add('missing_slots', `${row.code} has no ${type} slot assigned.`, { entry: row });
      }
    }
    for (const id of row.held) {
      if (!row.offering.slots.some((slot) => String(slot._id) === id)) {
        add('missing_slots', `An assigned ${row.code} slot no longer exists in the offering.`, { entry: row });
      }
    }

    // A seat counter above capacity means the slot is overbooked.
    for (const slot of row.heldSlots) {
      if (Number(slot.assignedStudentsCount || 0) > Number(slot.capacity || 0)) {
        add(
          'capacity',
          `${slotText(row.code, slot)} is over capacity (${slot.assignedStudentsCount}/${slot.capacity}).`,
          { entry: row, slot },
        );
      }
    }
  }

  // Timetable clashes between any two assigned slots.
  const placed = rows.flatMap((row) => row.heldSlots.map((slot) => ({ row, slot })));
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      if (overlaps(placed[i].slot, placed[j].slot)) {
        add(
          'clash',
          `${slotText(placed[i].row.code, placed[i].slot)} overlaps ${slotText(placed[j].row.code, placed[j].slot)}.`,
          { entry: placed[i].row, slot: placed[i].slot },
        );
      }
    }
  }

  // Credit hours: no courses / above the allowed or approved maximum block; below the minimum only warns.
  const total = rows.reduce((sum, row) => sum + (Number(row.course?.creditHours) || 0), 0);
  // Same allowance the draft-courses page enforces (Req 73): the student's standard allowance plus
  // settled extra hours for this term.
  const { maxAllowedHours: maximum } = await getDraftCreditAllowance(profile, schedule.term);
  if (schedule.bachelorProjectSeason) {
    const companions = rows.map((row) => row.course).filter((course) =>
      course && String(course._id) !== String(schedule.bachelorProjectCourse));
    const settled = await settledCompanionIds(profile._id, schedule.term);
    if (companions.some((course) => !settled.has(String(course._id)))) {
      add('credit_hours', 'All bachelor project companion courses require settled extra-hours approval.');
    }
    try {
      assertCompanionLimits(companions);
    } catch (error) {
      add('credit_hours', error.message);
    }
  }
  if (rows.length === 0 || total === 0) {
    add('credit_hours', 'The draft schedule has no courses.');
  } else if (total > maximum) {
    add('credit_hours', `Total credit hours (${total}) exceed the allowed/approved maximum of ${maximum}.`);
  } else if (total < CREDIT_LIMITS.min) {
    add('credit_hours', `Total credit hours (${total}) are below the usual minimum of ${CREDIT_LIMITS.min}.`, { blocking: false });
  }

  const groups = ISSUE_TYPES.map(({ type, label }) => ({
    type,
    label,
    issues: issues.filter((issue) => issue.type === type),
  })).filter((group) => group.issues.length > 0);

  const blockingCount = issues.filter((issue) => issue.blocking).length;
  return {
    valid: blockingCount === 0,
    hasIssues: issues.length > 0,
    blockingCount,
    warningCount: issues.length - blockingCount,
    totalCreditHours: total,
    creditLimits: { min: CREDIT_LIMITS.min, max: maximum },
    groups,
  };
}
