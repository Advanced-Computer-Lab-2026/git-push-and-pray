import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import RemovalRequest from '../models/RemovalRequest.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { SCHEDULE_STATUS, SCHEDULE_STATUSES } from '../constants/scheduleStatus.js';
import { AppError } from '../utils/AppError.js';
import {
  calculateCreditAllowance,
  computeScheduleSelectedHours,
  extractBachelorProjectInfo,
} from '../utils/creditHours.js';
import { getMandatoryCourseCandidates } from './view_advisor_failed_unattended_courses_service.js';
import { recordWorkflowAction } from './workflowStatusService.js';
import { loadCompletedResults } from '../utils/transcript.js';
import { toCodeKey } from './courseImportService.js';
import { assertCompanionLimits, BACHELOR_PROJECT_NAME, BACHELOR_SEASONS, companionCategory, isSettledExtraHours } from '../utils/bachelorProjectRules.js';
import { curriculumSemester, getBachelorEligibility, loadAdvisingOverview } from './advisingOverviewService.js';
import { loadStudentPreferences } from '../controllers/view_advisor_schedule_controller.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

async function findAdvisingStudent(id) {
  const key = String(id ?? '').trim();
  const filter = OBJECT_ID.test(key)
    ? { $or: [{ _id: key }, { user: key }] }
    : /^\d{2}-\d{4,5}$/.test(key)
      ? { studentId: key }
      : null;
  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);

  const profile = await StudentProfile.findOne(filter)
    .populate('user', 'fullName email role')
    .lean();
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }
  return profile;
}

async function resolveTerm(preferredTermId, schedule = null) {
  if (preferredTermId) {
    if (!OBJECT_ID.test(String(preferredTermId))) {
      throw new AppError('Invalid termId.', 400);
    }
    const term = await AcademicTerm.findById(preferredTermId).lean();
    if (!term) throw new AppError('Academic term not found.', 404);
    return term;
  }
  if (schedule?.term) {
    const term = await AcademicTerm.findById(schedule.term).lean();
    if (term) return term;
  }
  return (
    (await AcademicTerm.findOne({ status: 'Active' }).sort({ createdAt: -1 }).lean()) ||
    (await AcademicTerm.findOne().sort({ createdAt: -1 }).lean())
  );
}

export async function getDraftCreditAllowance(profile, termId) {
  const requests = await ExtraHoursRequest.find({
    $or: [{ studentProfile: profile._id }, { student: profile.user._id ?? profile.user }],
  }).select('totalHours totalRequestedHours term coordinatorDecision status').lean();
  const base = calculateCreditAllowance(profile);
  const approvedExtraHours = requests.length === 0
    ? Math.max(0, (Number(profile.approvedCreditHourLimit) || 0) - base.standardAllowance)
    : requests.filter((req) => (!req.term || String(req.term) === String(termId)) &&
      isSettledExtraHours(req))
      .reduce((sum, req) => sum + (Number(req.totalHours ?? req.totalRequestedHours) || 0), 0);
  return calculateCreditAllowance(profile, { approvedExtraHours });
}

const courseFields = 'code name creditHours courseType major recommendedSemester additionalCohorts prerequisites offeringSeason offeringSeasons';
const courseKey = (value) => toCodeKey(String(value));

export function isEligibleCourse(course, profile, term, passed) {
  if (passed.has(String(course._id)) || passed.has(courseKey(course.code))) return false;
  const semester = curriculumSemester(course, profile.major);
  if (semester === null || semester > profile.currentSemester) return false;
  const seasons = course.offeringSeasons?.length ? course.offeringSeasons : [course.offeringSeason].filter(Boolean);
  if (seasons.length && !seasons.some((season) => courseKey(season) === courseKey(term.season))) return false;
  return (course.prerequisites || []).every((prerequisite) => passed.has(courseKey(prerequisite)));
}

async function loadFilteredMandatoryCandidates(profile) {
  const [{ mandatoryCourseCandidates }, requests] = await Promise.all([
    getMandatoryCourseCandidates(String(profile._id)),
    RemovalRequest.find({
      student: profile._id,
      status: { $in: ['Pending', 'Approved'] },
    })
      .select('course status')
      .lean(),
  ]);

  const approvedSet = new Set((profile.approvedMandatoryCourseRemovals || []).map(String));
  const pendingSet = new Set();

  for (const req of requests) {
    if (req.status === 'Approved') approvedSet.add(String(req.course));
    if (req.status === 'Pending') pendingSet.add(String(req.course));
  }

  const candidates = mandatoryCourseCandidates.filter((course) => !approvedSet.has(String(course._id)));
  return { candidates, approvedSet, pendingSet };
}

async function releaseOfferingSeats(offeringId, slotIds, session = null) {
  for (const slotId of slotIds || []) {
    await CourseOffering.updateOne(
      { _id: offeringId, slots: { $elemMatch: { _id: slotId, assignedStudentsCount: { $gt: 0 } } } },
      { $inc: { 'slots.$.assignedStudentsCount': -1 } },
      { session },
    );
  }
}

async function recordDraftStartedSafe(profileId, termId, actorId) {
  try {
    await recordWorkflowAction(profileId, 'draft_started', {
      term: termId || null,
      actor: OBJECT_ID.test(String(actorId ?? '')) ? actorId : null,
    });
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 409) throw error;
  }
}

async function buildSelectionState(profile, { termId = null } = {}) {
  if (termId) await resolveTerm(termId);
  const schedule = await Schedule.findOne({
    student: profile._id,
    status: { $in: SCHEDULE_STATUSES },
    ...(termId ? { term: termId } : {}),
  })
    .sort({ updatedAt: -1 })
    .lean();

  const term = await resolveTerm(termId, schedule);
  const schedulingPreferences = term ? await loadStudentPreferences(profile, term._id) : null;

  const [{ candidates, pendingSet }, creditAllowance, results] = await Promise.all([
    loadFilteredMandatoryCandidates(profile),
    getDraftCreditAllowance(profile, term?._id),
    loadCompletedResults(String(profile.user._id)),
  ]);
  const passed = new Set(results.filter((result) => result.passed)
    .flatMap((result) => [String(result.course._id), courseKey(result.course.code)]));

  const candidateById = new Map(candidates.map((course) => [String(course._id), course]));

  // Load offerings referenced in the draft schedule and published offerings in the active term.
  const entryOfferingIds = (schedule?.entries || []).map((entry) => entry.courseOffering).filter(Boolean);
  const [entryOfferings, termOfferings] = await Promise.all([
    entryOfferingIds.length
      ? CourseOffering.find({ _id: { $in: entryOfferingIds } })
          .populate('course', courseFields)
          .lean()
      : [],
    term
      ? CourseOffering.find({ term: term._id })
          .populate('course', courseFields)
          .lean()
      : [],
  ]);

  const offeringById = new Map(entryOfferings.map((offering) => [String(offering._id), offering]));
  const preferredOfferingByCourseId = new Map();
  for (const offering of termOfferings) {
    if (!offering.course?._id) continue;
    const key = String(offering.course._id);
    const existing = preferredOfferingByCourseId.get(key);
    if (!existing || (!existing.published && offering.published)) {
      preferredOfferingByCourseId.set(key, offering);
    }
  }

  // Collect all courses currently selected in the draft schedule (deduplicated by course ID).
  const selectedCourseMap = new Map();
  for (const entry of schedule?.entries || []) {
    const offering = entry.courseOffering ? offeringById.get(String(entry.courseOffering)) : null;
    const courseDoc = offering?.course;
    const courseId = courseDoc?._id ? String(courseDoc._id) : entry.course ? String(entry.course) : null;
    if (!courseId) continue;
    const isMandatory = candidateById.has(courseId) || Boolean(entry.isMandatory) ||
      (schedule.mandatoryCourses || []).some((id) => String(id) === courseId);
    selectedCourseMap.set(courseId, {
      courseId,
      offeringId: offering ? String(offering._id) : null,
      code: courseDoc?.code ?? '',
      name: courseDoc?.name ?? '',
      creditHours: Number(courseDoc?.creditHours) || 0,
      courseType: courseDoc?.courseType ?? '',
      isMandatory,
      assignedSlotsCount: (entry.assignedSlots || []).length,
    });
  }

  const missingMandatoryCourseIds = (schedule?.mandatoryCourses || [])
    .map(String)
    .filter((id) => !selectedCourseMap.has(id));
  if (missingMandatoryCourseIds.length > 0) {
    const docs = await Course.find({ _id: { $in: missingMandatoryCourseIds } })
      .select('code name creditHours courseType')
      .lean();
    for (const doc of docs) {
      const id = String(doc._id);
      const offering = preferredOfferingByCourseId.get(id);
      selectedCourseMap.set(id, {
        courseId: id,
        offeringId: offering ? String(offering._id) : null,
        code: doc.code,
        name: doc.name,
        creditHours: Number(doc.creditHours) || 0,
        courseType: doc.courseType ?? '',
        isMandatory: true,
        assignedSlotsCount: 0,
      });
    }
  }

  // Reconcile missing details for entry.course rows that had no offering.
  const unresolvedIds = [...selectedCourseMap.values()]
    .filter((item) => !item.code)
    .map((item) => item.courseId);
  if (unresolvedIds.length > 0) {
    const docs = await Course.find({ _id: { $in: unresolvedIds } })
      .select('code name creditHours courseType')
      .lean();
    const docMap = new Map(docs.map((d) => [String(d._id), d]));
    for (const item of selectedCourseMap.values()) {
      if (!item.code && docMap.has(item.courseId)) {
        const d = docMap.get(item.courseId);
        item.code = d.code;
        item.name = d.name;
        item.creditHours = Number(d.creditHours) || 0;
        item.courseType = d.courseType ?? '';
      }
    }
  }

  const selectedCourses = [...selectedCourseMap.values()];
  const selectedCourseIds = new Set(selectedCourses.map((c) => c.courseId));
  const selectedMandatoryCourses = selectedCourses.filter((c) => c.isMandatory);
  const selectedNonMandatoryCourses = selectedCourses.filter((c) => !c.isMandatory);

  const bachelorProject = await extractBachelorProjectInfo(schedule, profile, selectedCourseIds);
  const bachelorProjectHours = bachelorProject.alreadyCountedInCourses ? 0 : bachelorProject.creditHours;

  const mandatoryHours = selectedMandatoryCourses.reduce((sum, c) => sum + c.creditHours, 0);
  const nonMandatoryHours = selectedNonMandatoryCourses.reduce((sum, c) => sum + c.creditHours, 0);
  const totalSelectedHours = mandatoryHours + nonMandatoryHours + bachelorProjectHours;
  const remainingHours = Math.max(0, creditAllowance.maxAllowedHours - totalSelectedHours);

  const unselectedMandatory = candidates.filter((c) => !selectedCourseIds.has(String(c._id)));
  const mandatoryConsumedAllAllowed =
    mandatoryHours + bachelorProjectHours >= creditAllowance.standardAllowance &&
    creditAllowance.approvedExtraHours === 0;

  let canAddNonMandatory = true;
  let blockReason = null;
  if (schedule && schedule.status !== SCHEDULE_STATUS.DRAFT) {
    canAddNonMandatory = false;
    blockReason = `This schedule is "${schedule.status}" and is read-only. Reopen it first.`;
  } else if (remainingHours <= 0) {
    canAddNonMandatory = false;
    blockReason =
      creditAllowance.approvedExtraHours === 0
        ? `Mandatory courses have consumed all ${creditAllowance.maxAllowedHours} allowed credit hours. Approved extra hours are required to add non-mandatory courses.`
        : `All ${creditAllowance.maxAllowedHours} allowed credit hours have been used.`;
  } else if (mandatoryConsumedAllAllowed) {
    canAddNonMandatory = false;
    blockReason = `Mandatory courses have consumed all ${creditAllowance.standardAllowance} standard allowed credit hours. Approved extra hours are required to add non-mandatory courses.`;
  } else if (unselectedMandatory.some((c) => (Number(c.creditHours) || 0) <= remainingHours)) {
    canAddNonMandatory = false;
    blockReason = 'Mandatory courses must be selected before adding other non-mandatory courses.';
  }

  const mandatoryCandidates = candidates.map((course) => {
    const id = String(course._id);
    const offering = preferredOfferingByCourseId.get(id) || null;
    return {
      courseId: id,
      code: course.code,
      name: course.name,
      creditHours: Number(course.creditHours) || 0,
      courseType: course.courseType ?? '',
      mandatoryReasons: course.mandatoryReasons || [],
      records: course.records || [],
      selected: selectedCourseIds.has(id),
      pendingRemoval: pendingSet.has(id),
      hasOffering: Boolean(offering),
      offeringId: offering ? String(offering._id) : null,
      offeringPublished: Boolean(offering?.published),
    };
  });

  const projectChoices = term && BACHELOR_SEASONS.includes(term.season)
    ? termOfferings.filter(({ published, course }) => published && BACHELOR_PROJECT_NAME.test(course?.name?.trim()))
    : [];
  const availableNonMandatoryCourses = schedule?.bachelorProjectSeason ? [] : termOfferings
    .filter((offering) => offering.published && offering.course?._id && !candidateById.has(String(offering.course._id)))
    .filter((offering) => !BACHELOR_PROJECT_NAME.test(offering.course.name?.trim()) &&
      isEligibleCourse(offering.course, profile, term, passed))
    .map((offering) => {
      const cid = String(offering.course._id);
      const creditHours = Number(offering.course.creditHours) || 0;
      return {
        courseId: cid,
        offeringId: String(offering._id),
        code: offering.course.code,
        name: offering.course.name,
        creditHours,
        courseType: offering.course.courseType ?? '',
        selected: selectedCourseIds.has(cid),
        fitsInRemainingHours: creditHours <= remainingHours,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  return {
    student: {
      id: String(profile._id),
      userId: String(profile.user._id),
      studentId: profile.studentId,
      fullName: profile.user.fullName,
      email: profile.user.email,
      major: profile.major,
      currentSemester: profile.currentSemester,
      gpa: profile.gpa ?? null,
      academicStanding: profile.academicStanding || 'Good Standing',
    },
    term: term
      ? {
          id: String(term._id),
          academicYear: term.academicYear,
          season: term.season,
          label: `${term.season} ${term.academicYear}`,
        }
      : null,
    schedule: schedule
      ? {
          id: String(schedule._id),
          version: schedule.__v ?? null,
          status: schedule.status,
          editable: schedule.status === SCHEDULE_STATUS.DRAFT,
          selectedCreditHours: totalSelectedHours,
          mandatoryCourseIds: selectedMandatoryCourses.map((c) => c.courseId),
          selectedCourses,
        }
      : {
          id: null,
          status: SCHEDULE_STATUS.DRAFT,
          editable: true,
          selectedCreditHours: 0,
          mandatoryCourseIds: [],
          selectedCourses: [],
        },
    creditAllowance: {
      ...creditAllowance,
      mandatoryHours,
      nonMandatoryHours,
      bachelorProjectHours,
      totalSelectedHours,
      remainingHours,
      mandatoryConsumedAllAllowed,
      canAddNonMandatory,
      blockReason,
    },
    bachelorProject: bachelorProject.course
      ? { ...bachelorProject.course, creditHours: bachelorProject.course.creditHours ?? bachelorProject.creditHours }
      : null,
    schedulingPreferences,
    bachelorPlanning: {
      eligibility: await getBachelorEligibility(profile, results),
      projectChoices: projectChoices.map(({ course }) => ({ id: String(course._id), code: course.code, name: course.name })),
      season: schedule?.bachelorProjectSeason ?? null,
      companionChoices: schedule?.bachelorProjectSeason ? termOfferings
        .filter(({ published, course }) => published && course && companionCategory(course) &&
          !BACHELOR_PROJECT_NAME.test(course.name?.trim()) && isEligibleCourse(course, profile, term, passed))
        .map(({ course }) => ({ id: String(course._id), code: course.code, name: course.name, hours: course.creditHours }))
        .filter((course) => !selectedCourseIds.has(course.id)) : [],
    },
    mandatoryCandidates,
    availableNonMandatoryCourses,
  };
}

export async function getDraftCourseSelection(studentIdentifier, options = {}) {
  const profile = await findAdvisingStudent(studentIdentifier);
  return buildSelectionState(profile, options);
}

export async function getAdvisingOverview(studentIdentifier) {
  const profile = await findAdvisingStudent(studentIdentifier);
  const schedule = await Schedule.findOne({ student: profile._id, status: { $in: SCHEDULE_STATUSES } })
    .sort({ updatedAt: -1 }).lean();
  const term = await resolveTerm(null, schedule);
  return loadAdvisingOverview(profile, schedule, term);
}

export async function createOpenDraft(studentIdentifier, termId, actorId) {
  const profile = await findAdvisingStudent(studentIdentifier);
  const schedule = await getOrCreateEditableDraftSchedule(profile, termId);
  await recordDraftStartedSafe(profile._id, schedule.term, actorId);
  return buildSelectionState(profile, { termId: String(schedule.term) });
}

async function getOrCreateEditableDraftSchedule(profile, termId) {
  const requestedTerm = termId ? await resolveTerm(termId) : null;
  const filter = {
    student: profile._id,
    status: { $in: SCHEDULE_STATUSES },
    ...(requestedTerm ? { term: requestedTerm._id } : {}),
  };
  let schedule = await Schedule.findOne(filter).sort({ updatedAt: -1 });

  if (!schedule) {
    const term = requestedTerm || await resolveTerm();
    if (!term) throw new AppError('No academic term is available to create a draft schedule.', 404);
    const key = { student: profile._id, term: term._id };
    try {
      schedule = await Schedule.findOneAndUpdate(
        key,
        { $setOnInsert: { status: SCHEDULE_STATUS.DRAFT, __v: 0 } },
        { upsert: true, new: true, timestamps: { updatedAt: false } },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      schedule = await Schedule.findOne(key);
    }
  }

  if (schedule && schedule.status !== SCHEDULE_STATUS.DRAFT) {
    throw new AppError(
      `The schedule is "${schedule.status}" and cannot be edited. Reopen it first.`,
      409,
    );
  }

  return schedule;
}

export async function selectMandatoryCourses(studentIdentifier, body = {}, actorId = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object.', 400);
  }
  const { courseIds, termId = null } = body;
  if (!Array.isArray(courseIds)) {
    throw new AppError('courseIds must be an array of course IDs.', 400);
  }
  const uniqueCourseIds = [...new Set(courseIds.map(String))];
  if (uniqueCourseIds.some((id) => !OBJECT_ID.test(id))) {
    throw new AppError('Every courseId must be a valid ID.', 400);
  }

  const profile = await findAdvisingStudent(studentIdentifier);
  const schedule = await getOrCreateEditableDraftSchedule(profile, termId);
  const [{ candidates }, creditAllowance] = await Promise.all([
    loadFilteredMandatoryCandidates(profile),
    getDraftCreditAllowance(profile, schedule.term),
  ]);

  const candidateById = new Map(candidates.map((course) => [String(course._id), course]));
  for (const courseId of uniqueCourseIds) {
    if (!candidateById.has(courseId)) {
      throw new AppError(
        `Course ${courseId} is not an eligible mandatory-course candidate (it may not be mandatory or may have an approved removal).`,
        409,
      );
    }
  }

  if (schedule.bachelorProjectSeason) {
    const approved = await settledCompanionIds(profile._id, schedule.term);
    if (uniqueCourseIds.some((id) => !approved.has(id))) {
      throw new AppError('Courses taken with the bachelor project require settled extra-hours approval.', 409);
    }
  }
  const selectedSet = new Set(uniqueCourseIds);

  // Inspect current entries to separate existing non-mandatory courses from mandatory ones.
  const entryOfferings = schedule.entries.length
    ? await CourseOffering.find({ _id: { $in: schedule.entries.map((e) => e.courseOffering).filter(Boolean) } })
        .populate('course', 'code name creditHours')
        .lean()
    : [];
  const offeringById = new Map(entryOfferings.map((o) => [String(o._id), o]));

  const keptEntries = [];
  const removedEntries = [];
  const existingNonMandatoryCourseIds = new Set();
  let nonMandatoryHours = 0;

  for (const entry of schedule.entries) {
    const offering = entry.courseOffering ? offeringById.get(String(entry.courseOffering)) : null;
    const cid = offering?.course?._id ? String(offering.course._id) : entry.course ? String(entry.course) : null;
    const isCurrentlyMandatory =
      Boolean(entry.isMandatory) ||
      (cid && candidateById.has(cid)) ||
      (cid && (schedule.mandatoryCourses || []).some((id) => String(id) === cid));

    if (isCurrentlyMandatory) {
      if (cid && selectedSet.has(cid)) {
        entry.isMandatory = true;
        if (!entry.course) entry.course = new mongoose.Types.ObjectId(cid);
        keptEntries.push(entry);
      } else {
        removedEntries.push(entry);
      }
    } else {
      keptEntries.push(entry);
      if (cid && !existingNonMandatoryCourseIds.has(cid)) {
        existingNonMandatoryCourseIds.add(cid);
        nonMandatoryHours += Number(offering?.course?.creditHours) || 0;
      }
    }
  }

  const mandatoryHours = uniqueCourseIds.reduce(
    (sum, id) => sum + (Number(candidateById.get(id)?.creditHours) || 0),
    0,
  );
  const bp = await extractBachelorProjectInfo(schedule, profile, new Set([...uniqueCourseIds, ...existingNonMandatoryCourseIds]));
  const bpHours = bp.alreadyCountedInCourses ? 0 : bp.creditHours;

  if (mandatoryHours + bpHours > creditAllowance.maxAllowedHours) {
    throw new AppError(
      `Selected mandatory courses (${mandatoryHours} hrs${bpHours ? ` + ${bpHours} bachelor project hrs` : ''}) exceed the student's allowed credit hours (${creditAllowance.maxAllowedHours} hrs).`,
      409,
    );
  }
  if (mandatoryHours + bpHours + nonMandatoryHours > creditAllowance.maxAllowedHours) {
    throw new AppError(
      `Selected mandatory courses (${mandatoryHours} hrs) plus existing non-mandatory courses (${nonMandatoryHours} hrs) exceed the allowed ${creditAllowance.maxAllowedHours} credit hours. Remove non-mandatory courses first.`,
      409,
    );
  }

  // Release slot seats for any removed mandatory entries.
  for (const entry of removedEntries) {
    if (entry.courseOffering && entry.assignedSlots?.length) {
      await releaseOfferingSeats(entry.courseOffering, entry.assignedSlots);
    }
  }

  // Add offerings for newly selected mandatory courses if an offering exists in this term.
  const keptCourseIds = new Set(
    keptEntries.map((entry) => {
      const offering = entry.courseOffering ? offeringById.get(String(entry.courseOffering)) : null;
      return offering?.course?._id ? String(offering.course._id) : entry.course ? String(entry.course) : null;
    }).filter(Boolean),
  );

  const missingIds = uniqueCourseIds.filter((id) => !keptCourseIds.has(id));
  if (missingIds.length > 0) {
    const offerings = await CourseOffering.find({
      term: schedule.term,
      course: { $in: missingIds },
    }).lean();
    const bestOfferingByCourse = new Map();
    for (const offering of offerings) {
      const cid = String(offering.course);
      const prev = bestOfferingByCourse.get(cid);
      if (!prev || (!prev.published && offering.published)) {
        bestOfferingByCourse.set(cid, offering);
      }
    }
    for (const cid of missingIds) {
      const offering = bestOfferingByCourse.get(cid);
      if (offering) {
        keptEntries.push({
          courseOffering: offering._id,
          course: new mongoose.Types.ObjectId(cid),
          isMandatory: true,
          assignedSlots: [],
        });
      }
    }
  }

  schedule.entries = keptEntries;
  schedule.mandatoryCourses = uniqueCourseIds.map((id) => new mongoose.Types.ObjectId(id));
  schedule.selectedCreditHours = await computeScheduleSelectedHours(schedule.toObject(), profile);
  await saveDraftChanges(schedule);

  await recordDraftStartedSafe(profile._id, schedule.term, actorId);

  return buildSelectionState(profile, { termId: String(schedule.term) });
}

export async function addNonMandatoryCourse(studentIdentifier, body = {}, actorId = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object.', 400);
  }
  const { courseId = null, offeringId = null, termId = null } = body;
  if (!courseId && !offeringId) {
    throw new AppError('A valid courseId or offeringId is required.', 400);
  }
  if (courseId && !OBJECT_ID.test(String(courseId))) throw new AppError('Invalid courseId.', 400);
  if (offeringId && !OBJECT_ID.test(String(offeringId))) throw new AppError('Invalid offeringId.', 400);

  const profile = await findAdvisingStudent(studentIdentifier);
  const schedule = await getOrCreateEditableDraftSchedule(profile, termId);
  const currentState = await buildSelectionState(profile, { termId: String(schedule.term) });

  let offering = null;
  if (offeringId) {
    offering = await CourseOffering.findOne({ _id: offeringId, term: schedule.term })
      .populate('course', courseFields)
      .lean();
  } else {
    offering = await CourseOffering.findOne({ course: courseId, term: schedule.term, published: true })
      .populate('course', courseFields)
      .lean();
    if (!offering) {
      offering = await CourseOffering.findOne({ course: courseId, term: schedule.term })
        .populate('course', courseFields)
        .lean();
    }
  }

  if (!offering || !offering.course) {
    throw new AppError('No course offering was found for this course in the active term.', 404);
  }

  const targetCourse = offering.course;
  if (schedule.bachelorProjectSeason) {
    throw new AppError('Request extra hours for courses taken with the bachelor project.', 409);
  }
  const targetCourseId = String(targetCourse._id);

  if (currentState.mandatoryCandidates.some((c) => c.courseId === targetCourseId)) {
    throw new AppError(
      `${targetCourse.code} is a mandatory course for this student. Select it in the mandatory courses section.`,
      409,
    );
  }

  if (currentState.schedule.selectedCourses.some((c) => c.courseId === targetCourseId)) {
    throw new AppError(`${targetCourse.code} is already in the draft schedule.`, 409);
  }

  if ((courseId && String(courseId).toLowerCase() !== targetCourseId) ||
    !currentState.availableNonMandatoryCourses.some((course) => course.offeringId === String(offering._id))) {
    throw new AppError(targetCourse.code + ' is not eligible for this student in the selected term.', 409);
  }

  if (!currentState.creditAllowance.canAddNonMandatory) {
    throw new AppError(currentState.creditAllowance.blockReason, 409);
  }

  const courseHours = Number(targetCourse.creditHours) || 0;
  if (currentState.creditAllowance.totalSelectedHours + courseHours > currentState.creditAllowance.maxAllowedHours) {
    throw new AppError(
      `Adding ${targetCourse.code} (${courseHours} hrs) exceeds the student's credit-hour allowance of ${currentState.creditAllowance.maxAllowedHours} hrs (${currentState.creditAllowance.totalSelectedHours} hrs currently used).`,
      409,
    );
  }

  schedule.entries.push({
    courseOffering: offering._id,
    course: targetCourse._id,
    isMandatory: false,
    assignedSlots: [],
  });
  schedule.selectedCreditHours = await computeScheduleSelectedHours(schedule.toObject(), profile);
  await saveDraftChanges(schedule);

  await recordDraftStartedSafe(profile._id, schedule.term, actorId);

  return buildSelectionState(profile, { termId: String(schedule.term) });
}

async function saveDraftChanges(schedule, session = null) {
  try {
    return await schedule.save({ session });
  } catch (error) {
    if (error.name === 'VersionError' || error.name === 'DocumentNotFoundError') {
      throw new AppError('The schedule was updated. Reload the draft and try again.', 409);
    }
    throw error;
  }
}

export async function removeCourseFromDraft(studentIdentifier, courseId, { termId = null, onlyNonMandatory = false } = {}) {
  if (!OBJECT_ID.test(String(courseId ?? ''))) {
    throw new AppError('Invalid courseId.', 400);
  }

  courseId = String(courseId).toLowerCase();
  const profile = await findAdvisingStudent(studentIdentifier);
  if (termId) await resolveTerm(termId);
  const schedule = await Schedule.findOne({
    student: profile._id,
    status: { $in: SCHEDULE_STATUSES },
    ...(termId ? { term: termId } : {}),
  }).sort({ updatedAt: -1 });

  if (!schedule) {
    throw new AppError('This student has no draft schedule.', 404);
  }
  if (schedule.status !== SCHEDULE_STATUS.DRAFT) {
    throw new AppError(`The schedule is "${schedule.status}" and cannot be edited. Reopen it first.`, 409);
  }

  const offerings = await CourseOffering.find({ course: courseId }).select('_id').lean();
  const offeringIdSet = new Set(offerings.map((o) => String(o._id)));

  const removedEntries = (schedule.entries || []).filter(
    (entry) =>
      (entry.courseOffering && offeringIdSet.has(String(entry.courseOffering))) ||
      (entry.course && String(entry.course) === String(courseId)),
  );
  const hadInMandatory = (schedule.mandatoryCourses || []).some((id) => String(id) === String(courseId));

  if (onlyNonMandatory) {
    if (String(schedule.bachelorProjectCourse) === courseId && schedule.bachelorProjectSeason) {
      throw new AppError('The bachelor project is managed from the bachelor project section.', 409);
    }
    const { candidates } = await loadFilteredMandatoryCandidates(profile);
    if (hadInMandatory || removedEntries.some((entry) => entry.isMandatory) ||
      candidates.some((course) => String(course._id) === courseId)) {
      throw new AppError('Use the mandatory course selection to change mandatory courses.', 409);
    }
  }

  if (removedEntries.length === 0 && !hadInMandatory) {
    throw new AppError('That course is not in the student\'s draft schedule.', 404);
  }


  schedule.entries = (schedule.entries || []).filter(
    (entry) =>
      !(entry.courseOffering && offeringIdSet.has(String(entry.courseOffering))) &&
      !(entry.course && String(entry.course) === String(courseId)),
  );
  schedule.mandatoryCourses = (schedule.mandatoryCourses || []).filter((id) => String(id) !== String(courseId));
  schedule.selectedCreditHours = await computeScheduleSelectedHours(schedule.toObject(), profile);
  const saveAndRelease = async (session = null) => {
    await saveDraftChanges(schedule, session);
    for (const entry of removedEntries) {
      if (entry.courseOffering && entry.assignedSlots?.length) {
        await releaseOfferingSeats(entry.courseOffering, entry.assignedSlots, session);
      }
    }
  };
  const topology = mongoose.connection.getClient().topology?.description?.type;
  if (topology === 'ReplicaSetWithPrimary' || topology === 'Sharded') {
    await mongoose.connection.transaction(saveAndRelease);
  } else {
    await saveAndRelease();
  }

  return buildSelectionState(profile, { termId: String(schedule.term) });
}

export async function saveIncompleteDraft(studentIdentifier, termId) {
  const profile = await findAdvisingStudent(studentIdentifier);
  const state = await buildSelectionState(profile, { termId });
  if (!state.schedule.id) throw new AppError('Create a draft schedule first.', 404);
  if (!state.schedule.editable) throw new AppError('Only draft schedules can be saved.', 409);
  const result = await Schedule.updateOne(
    { _id: state.schedule.id, status: SCHEDULE_STATUS.DRAFT, __v: state.schedule.version },
    { $set: { selectedCreditHours: state.creditAllowance.totalSelectedHours }, $inc: { __v: 1 } },
  );
  if (!result.matchedCount) throw new AppError('The schedule was updated. Reload the draft and try again.', 409);
  return buildSelectionState(profile, { termId: state.term.id });
}

export async function settledCompanionIds(profileId, termId) {
  const requests = await ExtraHoursRequest.find({ studentProfile: profileId, term: termId })
    .select('coordinatorDecision status courses.course').lean();
  return new Set(requests.filter(isSettledExtraHours)
    .flatMap((request) => (request.courses || []).map((item) => String(item.course))));
}

export async function setBachelorProject(studentIdentifier, { termId, courseId } = {}) {
  if (!OBJECT_ID.test(String(termId)) || !OBJECT_ID.test(String(courseId))) throw new AppError('Select a term and a bachelor project course.', 400);
  const profile = await findAdvisingStudent(studentIdentifier);
  const term = await resolveTerm(termId);
  if (!BACHELOR_SEASONS.includes(term.season) || !term.academicYear) {
    throw new AppError('The bachelor project must be scheduled in Winter or Spring.', 400);
  }
  const schedule = await Schedule.findOne({ student: profile._id, term: term._id });
  if (!schedule) throw new AppError('Create a draft for this term first.', 404);
  if (schedule.status !== SCHEDULE_STATUS.DRAFT) throw new AppError('Only a draft can be edited.', 409);
  if (schedule.bachelorProjectSeason && String(schedule.bachelorProjectCourse) === String(courseId).toLowerCase()) {
    return buildSelectionState(profile, { termId });
  }
  if (schedule.bachelorProjectSeason) {
    throw new AppError('A bachelor project is already scheduled in this term.', 409);
  }
  const [offering, state, pending] = await Promise.all([
    CourseOffering.findOne({ term: term._id, course: courseId, published: true }).populate('course', courseFields).lean(),
    buildSelectionState(profile, { termId }),
    ExtraHoursRequest.exists({ studentProfile: profile._id, term: term._id, status: /^(pending|awaiting)/i }),
  ]);
  if (pending) throw new AppError('Resolve the existing extra-hours request before scheduling the bachelor project.', 409);
  const { eligibility } = state.bachelorPlanning;
  if (!eligibility.eligible) throw new AppError(eligibility.reason, 409);
  if (!BACHELOR_PROJECT_NAME.test(offering?.course?.name?.trim())) {
    throw new AppError('Choose a published bachelor project offering for the selected term.', 409);
  }
  const id = String(offering.course._id);
  const companions = state.schedule.selectedCourses.filter((course) => course.courseId !== id);
  assertCompanionLimits(companions);
  const approved = await settledCompanionIds(profile._id, term._id);
  if (companions.some((course) => !approved.has(course.courseId))) {
    throw new AppError('Remove existing courses without settled extra hours before adding the bachelor project.', 409);
  }
  const projectHours = Number(offering.course.creditHours);
  if (!(projectHours > 0) || projectHours > state.creditAllowance.standardAllowance) {
    throw new AppError('The project must fit the student’s standard credit-hour allowance.', 409);
  }
  if (!schedule.entries.some((entry) => String(entry.courseOffering) === String(offering._id))) {
    schedule.entries.push({ courseOffering: offering._id, course: offering.course._id, assignedSlots: [] });
  }
  schedule.bachelorProjectCourse = offering.course._id;
  schedule.bachelorProjectHours = projectHours;
  schedule.bachelorProjectSeason = term.season;
  schedule.bachelorProjectAcademicYear = term.academicYear;
  schedule.selectedCreditHours = await computeScheduleSelectedHours(schedule.toObject(), profile);
  try {
    await saveDraftChanges(schedule);
  } catch (error) {
    if (error.code === 11000) throw new AppError('A bachelor project is already scheduled for this academic year.', 409);
    throw error;
  }
  return buildSelectionState(profile, { termId });
}

export async function validateBachelorCompanions(profile, termId, courses) {
  if (!termId) return false;
  const schedule = await Schedule.findOne({ student: profile._id, term: termId,
    bachelorProjectSeason: { $in: BACHELOR_SEASONS } }).lean();
  if (!schedule) return false;
  if (schedule.status !== SCHEDULE_STATUS.DRAFT) throw new AppError('Only a draft can accept companion courses.', 409);
  const state = await buildSelectionState(profile, { termId });
  const eligible = new Set(state.bachelorPlanning.companionChoices.map((course) => course.id));
  const courseIds = courses.map((course) => String(course?._id));
  if (new Set(courseIds).size !== courses.length || courseIds.some((id) => !eligible.has(id))) {
    throw new AppError('Select eligible companion courses offered in this project term.', 409);
  }
  const selected = state.schedule.selectedCourses.filter((course) => course.courseId !== String(schedule.bachelorProjectCourse));
  assertCompanionLimits([...selected, ...courses]);
  return true;
}
