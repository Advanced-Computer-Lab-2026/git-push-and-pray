import mongoose from 'mongoose';
import { ANALYTICS_CONFIG } from '../config/analyticsConfig.js';
import { ROLES } from '../constants/roles.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Enrollment from '../models/Enrollment.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import { AppError } from '../utils/AppError.js';
import { formatCsv } from '../utils/csv.js';
import { isFailingGrade, PASS_PERCENTAGE } from '../utils/transcript.js';
import {
  computeCourseStatusesFromData,
  computeStudentProgressFromData,
  resolveRelevantTerm,
} from './academicProgress/index.js';
import { buildCourseGraphFromCourses } from './academicProgress/courseGraph.js';
import { toCodeKey } from './courseImportService.js';
import {
  buildFillRateStats,
  buildRecommendations,
  buildRoomUtilizationHeatmap,
  extractBuildingFromRoom,
} from './analyticsPure.js';

const VALID_FILL_STATUSES = new Set(['full', 'almost_full', 'underused', 'balanced']);
const VALID_COMPONENTS = new Set(['lecture', 'tutorial', 'lab']);
const MAKEUP_SEASONS = { 'first-makeup': 'First Makeup', 'second-makeup': 'Second Makeup' };
const COURSE_FIELDS =
  'code codeKey name creditHours lectureHours tutorialHours labHours courseType faculty major recommendedSemester additionalCohorts offeringSeason offeringSeasons prerequisites';

function normalizeString(val) {
  return typeof val === 'string' ? val.trim() : '';
}

export async function parseAnalyticsFilters(query = {}) {
  const term = await resolveRelevantTerm(normalizeString(query.termId) || null);
  const building = normalizeString(query.building).toUpperCase();
  const room = normalizeString(query.room);
  const courseCode = normalizeString(query.courseCode).toUpperCase();
  const status = normalizeString(query.status).toLowerCase();
  const componentType = normalizeString(query.componentType).toLowerCase();

  if (status && !VALID_FILL_STATUSES.has(status)) {
    throw new AppError(`Invalid status filter "${query.status}".`, 400);
  }
  if (componentType && !VALID_COMPONENTS.has(componentType)) {
    throw new AppError(`Invalid componentType filter "${query.componentType}".`, 400);
  }

  return {
    term,
    termObjectId: term._id ? new mongoose.Types.ObjectId(term._id) : null,
    building,
    room,
    courseCode,
    status,
    componentType,
  };
}

/**
 * Mongo aggregation pipeline returning flat published offering slot rows for a term.
 */
async function aggregateTermOfferingSlots(termObjectId) {
  if (!termObjectId) return [];
  return CourseOffering.aggregate([
    { $match: { term: termObjectId, published: true } },
    {
      $lookup: {
        from: 'courses',
        localField: 'course',
        foreignField: '_id',
        as: 'courseDoc',
      },
    },
    { $unwind: { path: '$courseDoc', preserveNullAndEmptyArrays: true } },
    { $unwind: '$slots' },
    {
      $project: {
        _id: 0,
        offeringId: { $toString: '$_id' },
        courseId: { $toString: '$course' },
        courseCode: { $ifNull: ['$courseDoc.code', 'UNKNOWN'] },
        courseName: { $ifNull: ['$courseDoc.name', 'Unknown Course'] },
        creditHours: { $ifNull: ['$courseDoc.creditHours', 0] },
        slotId: { $toString: '$slots._id' },
        componentType: '$slots.componentType',
        groupNumber: { $ifNull: ['$slots.groupNumber', ''] },
        day: '$slots.day',
        startTime: '$slots.startTime',
        endTime: '$slots.endTime',
        room: { $ifNull: ['$slots.location', ''] },
        capacity: { $ifNull: ['$slots.capacity', 0] },
        assigned: { $ifNull: ['$slots.assignedStudentsCount', 0] },
      },
    },
    { $sort: { courseCode: 1, componentType: 1, groupNumber: 1, day: 1, startTime: 1 } },
  ]);
}

function applySlotFilters(rows, filters) {
  return rows.filter((row) => {
    if (filters.building && extractBuildingFromRoom(row.room) !== filters.building) return false;
    if (filters.room && row.room.toLowerCase() !== filters.room.toLowerCase()) return false;
    if (filters.courseCode && !row.courseCode.toUpperCase().includes(filters.courseCode)) return false;
    if (filters.componentType && row.componentType !== filters.componentType) return false;
    return true;
  });
}

/**
 * View 1: Room utilization heatmap (days × time blocks) with term, building, and room filters.
 */
export async function getUtilizationAnalytics(query = {}) {
  const filters = await parseAnalyticsFilters(query);
  const allTermSlots = await aggregateTermOfferingSlots(filters.termObjectId);

  const allTermRooms = [...new Set(allTermSlots.map((s) => String(s.room || '').trim()).filter(Boolean))].sort();
  const buildings = [...new Set(allTermRooms.map((r) => extractBuildingFromRoom(r)))].sort();

  const filteredSlots = allTermSlots.filter((row) => {
    if (filters.courseCode && !row.courseCode.toUpperCase().includes(filters.courseCode)) return false;
    if (filters.componentType && row.componentType !== filters.componentType) return false;
    return true;
  });

  const heatmap = buildRoomUtilizationHeatmap({
    slotRows: filteredSlots,
    allRooms: allTermRooms,
    days: ANALYTICS_CONFIG.days,
    standardBlocks: ANALYTICS_CONFIG.standardTimeBlocks,
    buildingFilter: filters.building,
    roomFilter: filters.room,
  });

  return {
    term: {
      id: filters.term._id ? String(filters.term._id) : null,
      season: filters.term.season,
      academicYear: filters.term.academicYear,
      status: filters.term.status,
    },
    empty: allTermSlots.length === 0,
    buildings,
    allRooms: allTermRooms,
    ...heatmap,
  };
}

/**
 * View 2: Offering fill rates per course and per group with threshold badges.
 */
export async function getFillRatesAnalytics(query = {}) {
  const filters = await parseAnalyticsFilters(query);
  const allTermSlots = await aggregateTermOfferingSlots(filters.termObjectId);
  const filteredSlots = applySlotFilters(allTermSlots, filters);

  const stats = buildFillRateStats(filteredSlots, ANALYTICS_CONFIG.fillRateThresholds);
  const groups = filters.status
    ? stats.groups.filter((g) => g.status === filters.status)
    : stats.groups;
  const courses = filters.status
    ? stats.courses.filter((c) => groups.some((g) => g.courseCode === c.courseCode))
    : stats.courses;

  const buildings = [...new Set(allTermSlots.map((s) => extractBuildingFromRoom(s.room)).filter(Boolean))].sort();
  const allRooms = [...new Set(allTermSlots.map((s) => String(s.room || '').trim()).filter(Boolean))].sort();

  return {
    term: {
      id: filters.term._id ? String(filters.term._id) : null,
      season: filters.term.season,
      academicYear: filters.term.academicYear,
      status: filters.term.status,
    },
    empty: allTermSlots.length === 0,
    thresholds: ANALYTICS_CONFIG.fillRateThresholds,
    buildings,
    allRooms,
    groups,
    courses,
  };
}

/**
 * View 3: Demand vs Supply per course and per component (lecture/tutorial/lab).
 * Supply comes from MongoDB aggregation over published CourseOffering slots;
 * Demand reuses the Phase 1 academicProgress rules across active advising students.
 */
export async function getDemandSupplyAnalytics(query = {}) {
  const filters = await parseAnalyticsFilters(query);
  const term = filters.term;

  const [
    supplyAgg,
    allCourses,
    activeAdvisingUsers,
    allEnrollments,
    allCourseRecords,
    processedSchedules,
  ] = await Promise.all([
    filters.termObjectId
      ? CourseOffering.aggregate([
          { $match: { term: filters.termObjectId, published: true } },
          { $unwind: '$slots' },
          {
            $group: {
              _id: { course: '$course', componentType: '$slots.componentType' },
              publishedSeats: { $sum: { $ifNull: ['$slots.capacity', 0] } },
              assignedSeats: { $sum: { $ifNull: ['$slots.assignedStudentsCount', 0] } },
              groupCount: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
    Course.find({}).select(COURSE_FIELDS).sort({ recommendedSemester: 1, code: 1 }).lean(),
    User.find({ role: ROLES.ADVISING_STUDENT, accountStatus: { $ne: 'inactive' } })
      .select('_id fullName email role accountStatus')
      .lean(),
    Enrollment.find({ status: { $in: ['completed', 'registered'] } })
      .populate('course', 'code name creditHours')
      .populate('term', 'season academicYear')
      .lean(),
    CourseRecord.find({})
      .populate('course', 'code name creditHours courseType recommendedSemester')
      .populate('term', 'season academicYear')
      .lean(),
    StudentSchedule.find({ status: 'Processed' }).sort({ updatedAt: -1 }).lean(),
  ]);

  const userIds = activeAdvisingUsers.map((u) => u._id);
  const profiles = await StudentProfile.find({ user: { $in: userIds } }).lean();
  const userById = new Map(activeAdvisingUsers.map((u) => [String(u._id), u]));

  // Index preloaded academic data by student user/profile ID
  const completedEnrollByUser = new Map();
  const registeredEnrollByUser = new Map();
  for (const enr of allEnrollments) {
    if (!enr.course || !enr.term) continue;
    const uid = String(enr.student);
    if (enr.status === 'completed') {
      const arr = completedEnrollByUser.get(uid) || [];
      arr.push(enr);
      completedEnrollByUser.set(uid, arr);
    } else if (enr.status === 'registered') {
      const arr = registeredEnrollByUser.get(uid) || [];
      arr.push(enr);
      registeredEnrollByUser.set(uid, arr);
    }
  }

  const recordsByProfile = new Map();
  for (const rec of allCourseRecords) {
    if (!rec.course || !rec.term) continue;
    const pid = String(rec.student);
    const arr = recordsByProfile.get(pid) || [];
    arr.push(rec);
    recordsByProfile.set(pid, arr);
  }

  const latestProcessedByUser = new Map();
  for (const sched of processedSchedules) {
    const uid = String(sched.student);
    if (!latestProcessedByUser.has(uid)) latestProcessedByUser.set(uid, sched);
  }

  const graphCache = new Map();
  const getGraphForMajor = (major) => {
    const mKey = String(major || '__all__');
    if (!graphCache.has(mKey)) {
      graphCache.set(mKey, buildCourseGraphFromCourses(allCourses, major));
    }
    return graphCache.get(mKey);
  };

  // Track demand per course codeKey
  const demandByCode = new Map(); // codeKey -> { standardStudents: Set, forcedStudents: Set, allStudents: Set }
  const ensureDemandBucket = (key) => {
    let b = demandByCode.get(key);
    if (!b) {
      b = { standardStudents: new Set(), forcedStudents: new Set(), allStudents: new Set() };
      demandByCode.set(key, b);
    }
    return b;
  };

  for (const profile of profiles) {
    const user = userById.get(String(profile.user));
    if (!user) continue;
    const uid = String(user._id);
    const pid = String(profile._id);
    const approvedRemovals = new Set((profile.approvedMandatoryCourseRemovals || []).map(String));

    const userCompleted = completedEnrollByUser.get(uid) || [];
    const enrolledPairs = new Set(userCompleted.map((e) => `${e.course._id}:${e.term._id}`));

    const results = userCompleted.map((e) => ({
      course: e.course,
      academicYear: e.term.academicYear,
      season: e.term.season,
      term: `${e.term.season} ${e.term.academicYear}`,
      grade: e.grade || '',
      passed: !isFailingGrade(e.grade),
    }));

    const studentRecords = recordsByProfile.get(pid) || [];
    const mandatoryMap = new Map();

    for (const rec of studentRecords) {
      if (rec.gradePercentage !== null && rec.gradePercentage !== undefined) {
        if (!(rec.attemptType === 'regular' && enrolledPairs.has(`${rec.course._id}:${rec.term._id}`))) {
          const season = MAKEUP_SEASONS[rec.attemptType] || rec.term.season;
          results.push({
            course: rec.course,
            academicYear: rec.term.academicYear,
            season,
            term: MAKEUP_SEASONS[rec.attemptType]
              ? `${season} (${rec.term.season}) ${rec.term.academicYear}`
              : `${rec.term.season} ${rec.term.academicYear}`,
            grade: `${rec.gradePercentage}%`,
            passed: rec.gradePercentage >= PASS_PERCENTAGE,
          });
        }
      }
      const reasons = [...new Set(rec.mandatoryReasons || [])];
      if (reasons.length > 0 && !approvedRemovals.has(String(rec.course._id))) {
        const cid = String(rec.course._id);
        const existing = mandatoryMap.get(cid) || {
          courseId: cid,
          code: rec.course.code,
          name: rec.course.name,
          mandatoryReasons: [],
        };
        for (const r of reasons) {
          if (!existing.mandatoryReasons.includes(r)) existing.mandatoryReasons.push(r);
        }
        mandatoryMap.set(cid, existing);
      }
    }

    const currentCourses = [];
    const seenCurrent = new Set();
    const proc = latestProcessedByUser.get(uid);
    if (proc && String(proc.termId || '') !== String(term._id || '')) {
      for (const c of proc.courses || []) {
        const key = toCodeKey(c.courseCode);
        if (!key || seenCurrent.has(key)) continue;
        seenCurrent.add(key);
        currentCourses.push({ code: c.courseCode, name: c.courseName, creditHours: c.creditHours || 0 });
      }
    }
    for (const enr of registeredEnrollByUser.get(uid) || []) {
      if (String(enr.term?._id || '') === String(term._id || '')) continue;
      const key = toCodeKey(enr.course.code);
      if (!key || seenCurrent.has(key)) continue;
      seenCurrent.add(key);
      currentCourses.push({ courseId: String(enr.course._id), code: enr.course.code, name: enr.course.name, creditHours: enr.course.creditHours || 0 });
    }

    const graph = getGraphForMajor(profile.major);
    const progress = computeStudentProgressFromData({
      profile,
      user,
      results,
      currentCourses,
      mandatoryCandidates: [...mandatoryMap.values()],
      majorCourses: graph.nodes.map((n) => ({
        _id: n.id,
        code: n.code,
        name: n.name,
        creditHours: n.creditHours,
        courseType: n.courseType,
        major: n.major,
        recommendedSemester: n.semester,
        additionalCohorts: n.additionalCohorts,
        offeringSeasons: n.offeringSeasons,
        prerequisites: n.rawPrerequisites,
      })),
    });

    const forcedKeys = new Set([
      ...progress.failedCourses.map((c) => toCodeKey(c.code)),
      ...progress.unattendedCourses.map((c) => toCodeKey(c.code)),
    ]);

    const statusReport = computeCourseStatusesFromData({ graph, progress, profile, term });
    for (const courseStatus of statusReport.courses) {
      const cKey = toCodeKey(courseStatus.code);
      const isForced = forcedKeys.has(cKey) || courseStatus.status === 'failed';
      const isStandardEligible =
        courseStatus.status === 'available' && courseStatus.eligibleThisSemester;

      if (!isForced && !isStandardEligible) continue;
      const bucket = ensureDemandBucket(cKey);
      if (isForced) bucket.forcedStudents.add(uid);
      if (isStandardEligible && !isForced) bucket.standardStudents.add(uid);
      bucket.allStudents.add(uid);
    }
  }

  // Group Mongo supply aggregation by courseId
  const supplyByCourseId = new Map();
  for (const row of supplyAgg) {
    const cid = String(row._id.course);
    let compMap = supplyByCourseId.get(cid);
    if (!compMap) {
      compMap = new Map();
      supplyByCourseId.set(cid, compMap);
    }
    compMap.set(row._id.componentType, {
      publishedSeats: row.publishedSeats,
      assignedSeats: row.assignedSeats,
      groupCount: row.groupCount,
    });
  }

  const courses = [];
  for (const course of allCourses) {
    const cid = String(course._id);
    const cKey = toCodeKey(course.code);
    const demandBucket = demandByCode.get(cKey);
    const supplyCompMap = supplyByCourseId.get(cid);

    const totalDemand = demandBucket?.allStudents.size || 0;
    const forcedDemand = demandBucket?.forcedStudents.size || 0;
    const standardDemand = demandBucket?.standardStudents.size || 0;

    if (totalDemand === 0 && !supplyCompMap) continue;
    if (filters.courseCode && !course.code.toUpperCase().includes(filters.courseCode)) continue;

    // Determine components applicable to this course
    const componentSet = new Set();
    if (supplyCompMap) {
      for (const comp of supplyCompMap.keys()) componentSet.add(comp);
    }
    if ((Number(course.lectureHours) || 0) > 0) componentSet.add('lecture');
    if ((Number(course.tutorialHours) || 0) > 0) componentSet.add('tutorial');
    if ((Number(course.labHours) || 0) > 0) componentSet.add('lab');
    if (componentSet.size === 0) componentSet.add('lecture');

    const components = ['lecture', 'tutorial', 'lab']
      .filter((comp) => componentSet.has(comp))
      .filter((comp) => !filters.componentType || comp === filters.componentType)
      .map((componentType) => {
        const sup = supplyCompMap?.get(componentType) || { publishedSeats: 0, assignedSeats: 0, groupCount: 0 };
        const gap = sup.publishedSeats - totalDemand;
        const shortage = Math.max(0, totalDemand - sup.publishedSeats);
        return {
          componentType,
          demand: totalDemand,
          publishedSeats: sup.publishedSeats,
          assignedSeats: sup.assignedSeats,
          groupCount: sup.groupCount,
          gap,
          shortage,
          hasShortage: shortage > 0,
        };
      });

    if (components.length === 0) continue;

    const minSupply = Math.min(...components.map((c) => c.publishedSeats));
    const maxShortage = Math.max(0, ...components.map((c) => c.shortage));
    const hasShortage = components.some((c) => c.hasShortage);

    courses.push({
      courseId: cid,
      courseCode: course.code,
      courseName: course.name,
      creditHours: course.creditHours,
      totalDemand,
      forcedDemand,
      standardDemand,
      minPublishedSeats: minSupply,
      maxShortage,
      hasShortage,
      hasOffering: Boolean(supplyCompMap),
      components,
    });
  }

  courses.sort(
    (a, b) =>
      b.maxShortage - a.maxShortage ||
      b.totalDemand - a.totalDemand ||
      a.courseCode.localeCompare(b.courseCode),
  );

  const hasOfferingsInTerm = supplyAgg.length > 0;

  return {
    term: {
      id: term._id ? String(term._id) : null,
      season: term.season,
      academicYear: term.academicYear,
      status: term.status,
    },
    empty: !hasOfferingsInTerm && courses.length === 0,
    hasOfferingsInTerm,
    demandDefinition: ANALYTICS_CONFIG.demandDefinition,
    activeAdvisingStudentsCount: profiles.length,
    shortageCoursesCount: courses.filter((c) => c.hasShortage).length,
    totalSeatShortage: courses.reduce((sum, c) => sum + c.maxShortage, 0),
    courses,
  };
}

/**
 * View 4: Slot-change request hotspots via MongoDB aggregation on SlotChangeRequest.
 */
export async function getHotspotsAnalytics(query = {}) {
  const filters = await parseAnalyticsFilters(query);
  if (!filters.termObjectId) {
    return { term: filters.term, empty: true, totalRequests: 0, mostRequestedFrom: [], mostRequestedReplacements: [] };
  }

  const baseMatch = { term: filters.termObjectId };
  if (filters.courseCode) baseMatch.courseCode = { $regex: filters.courseCode, $options: 'i' };
  if (filters.componentType) baseMatch.componentType = filters.componentType;
  if (filters.room) baseMatch['currentSlot.room'] = { $regex: `^${filters.room}$`, $options: 'i' };

  const [fromRows, approvedReplacementRows, preferenceRows] = await Promise.all([
    SlotChangeRequest.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: {
            courseCode: '$courseCode',
            componentType: '$componentType',
            groupNumber: { $ifNull: ['$currentSlot.groupNumber', ''] },
            day: '$currentSlot.day',
            startTime: '$currentSlot.startTime',
            endTime: '$currentSlot.endTime',
            room: { $ifNull: ['$currentSlot.room', ''] },
          },
          courseName: { $first: { $ifNull: ['$courseName', '$courseCode'] } },
          requestCount: { $sum: 1 },
          pendingCount: { $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] } },
          approvedCount: { $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] } },
          rejectedCount: { $sum: { $cond: [{ $eq: ['$status', 'Rejected'] }, 1, 0] } },
        },
      },
      { $sort: { requestCount: -1, pendingCount: -1, '_id.courseCode': 1 } },
      { $limit: 20 },
    ]),
    SlotChangeRequest.aggregate([
      {
        $match: {
          ...baseMatch,
          status: 'Approved',
          $or: [
            { 'response.approvedSlot': { $ne: null } },
            { replacementSlot: { $ne: null } },
          ],
        },
      },
      {
        $project: {
          courseCode: 1,
          courseName: 1,
          componentType: 1,
          targetSlot: { $ifNull: ['$response.approvedSlot', '$replacementSlot'] },
        },
      },
      {
        $group: {
          _id: {
            courseCode: '$courseCode',
            componentType: '$componentType',
            groupNumber: { $ifNull: ['$targetSlot.groupNumber', ''] },
            day: { $ifNull: ['$targetSlot.day', ''] },
            startTime: { $ifNull: ['$targetSlot.startTime', ''] },
            endTime: { $ifNull: ['$targetSlot.endTime', ''] },
            room: { $ifNull: ['$targetSlot.room', '$targetSlot.location'] },
          },
          courseName: { $first: { $ifNull: ['$courseName', '$courseCode'] } },
          requestCount: { $sum: 1 },
        },
      },
      { $sort: { requestCount: -1, '_id.courseCode': 1 } },
      { $limit: 20 },
    ]),
    SlotChangeRequest.aggregate([
      {
        $match: {
          ...baseMatch,
          preferenceNote: { $nin: [null, ''] },
        },
      },
      {
        $project: {
          courseCode: 1,
          courseName: 1,
          componentType: 1,
          preferenceNote: 1,
        },
      },
    ]),
  ]);

  const mostRequestedFrom = fromRows
    .map((r) => ({
      courseCode: r._id.courseCode,
      courseName: r.courseName,
      componentType: r._id.componentType,
      groupNumber: r._id.groupNumber || '',
      day: r._id.day,
      startTime: r._id.startTime,
      endTime: r._id.endTime,
      room: r._id.room || '',
      building: extractBuildingFromRoom(r._id.room),
      requestCount: r.requestCount,
      pendingCount: r.pendingCount,
      approvedCount: r.approvedCount,
      rejectedCount: r.rejectedCount,
    }))
    .filter((r) => !filters.building || r.building === filters.building);

  // Merge approved replacements with preference-note group/day mentions (deduped only as supplementary demand)
  const replacementMap = new Map();
  for (const r of approvedReplacementRows) {
    const key = `${r._id.courseCode}::${r._id.componentType}::${r._id.groupNumber || r._id.day}::${r._id.startTime}`;
    replacementMap.set(key, {
      courseCode: r._id.courseCode,
      courseName: r.courseName,
      componentType: r._id.componentType,
      groupNumber: r._id.groupNumber || '',
      day: r._id.day || '',
      startTime: r._id.startTime || '',
      endTime: r._id.endTime || '',
      room: r._id.room || '',
      requestCount: r.requestCount,
      source: 'approved',
    });
  }

  for (const pref of preferenceRows) {
    const note = String(pref.preferenceNote || '');
    const groupMatch = /\b([LT]|Lab)\s*[-]?\s*(\d+)\b/i.exec(note);
    const dayMatch = /\b(Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday)\b/i.exec(note);
    if (!groupMatch && !dayMatch) continue;
    const grp = groupMatch ? `${groupMatch[1].length > 1 ? 'Lab' : groupMatch[1].toUpperCase()}${groupMatch[2]}` : '';
    const day = dayMatch ? dayMatch[1].charAt(0).toUpperCase() + dayMatch[1].slice(1).toLowerCase() : '';
    const key = `${pref.courseCode}::${pref.componentType}::${grp || day}::pref`;
    const existing = replacementMap.get(key) || {
      courseCode: pref.courseCode,
      courseName: pref.courseName || pref.courseCode,
      componentType: pref.componentType,
      groupNumber: grp,
      day,
      startTime: '',
      endTime: '',
      room: '',
      requestCount: 0,
      source: 'preference_note',
    };
    existing.requestCount += 1;
    replacementMap.set(key, existing);
  }

  const mostRequestedReplacements = [...replacementMap.values()].sort(
    (a, b) => b.requestCount - a.requestCount || a.courseCode.localeCompare(b.courseCode),
  );

  const totalRequests = mostRequestedFrom.reduce((sum, r) => sum + r.requestCount, 0);

  return {
    term: {
      id: String(filters.term._id),
      season: filters.term.season,
      academicYear: filters.term.academicYear,
      status: filters.term.status,
    },
    empty: totalRequests === 0,
    totalRequests,
    mostRequestedFrom,
    mostRequestedReplacements,
  };
}

/**
 * View 5: Summary cards across capacity, seat fill, shortages, rooms, and hotspots.
 */
export async function getSummaryAnalytics(query = {}) {
  const [fillRates, utilization, demandSupply, hotspots] = await Promise.all([
    getFillRatesAnalytics(query),
    getUtilizationAnalytics(query),
    getDemandSupplyAnalytics(query),
    getHotspotsAnalytics(query),
  ]);

  return buildSummaryAnalytics({ fillRates, utilization, demandSupply, hotspots });
}

function buildSummaryAnalytics({ fillRates, utilization, demandSupply, hotspots }) {
  const totalPublishedSeats = fillRates.groups.reduce((s, g) => s + g.capacity, 0);
  const totalAssignedSeats = fillRates.groups.reduce((s, g) => s + g.assigned, 0);
  const overallSeatUtilizationPercent =
    totalPublishedSeats > 0 ? Math.round((totalAssignedSeats / totalPublishedSeats) * 1000) / 10 : 0;

  return {
    term: fillRates.term,
    empty: fillRates.empty && hotspots.empty,
    thresholds: ANALYTICS_CONFIG.fillRateThresholds,
    demandDefinition: ANALYTICS_CONFIG.demandDefinition,
    totalPublishedSeats,
    totalAssignedSeats,
    overallSeatUtilizationPercent,
    roomUtilizationPercent: utilization.overallUtilizationPercent,
    totalRoomsCount: utilization.totalRoomsCount,
    totalGroups: fillRates.groups.length,
    fullGroupsCount: fillRates.groups.filter((g) => g.status === 'full').length,
    almostFullGroupsCount: fillRates.groups.filter((g) => g.status === 'almost_full').length,
    underusedGroupsCount: fillRates.groups.filter((g) => g.status === 'underused').length,
    shortageCoursesCount: demandSupply.shortageCoursesCount,
    totalSeatShortage: demandSupply.totalSeatShortage,
    hotspotsCount: hotspots.totalRequests,
  };
}

export async function getAnalyticsAssistantData(query = {}) {
  const [fillRates, utilization, demandSupply, hotspots] = await Promise.all([
    getFillRatesAnalytics(query),
    getUtilizationAnalytics(query),
    getDemandSupplyAnalytics(query),
    getHotspotsAnalytics(query),
  ]);
  const recommendations = buildRecommendations({
    demandSupply: demandSupply.courses,
    fillRates,
    heatmap: utilization,
    hotspots,
    config: ANALYTICS_CONFIG,
  });

  return {
    summary: buildSummaryAnalytics({ fillRates, utilization, demandSupply, hotspots }),
    demandSupply,
    fillRates,
    utilization,
    hotspots,
    recommendations: { term: fillRates.term, empty: fillRates.empty && recommendations.length === 0, recommendations },
  };
}

/**
 * View 6: Actionable recommendations backed by supporting numbers.
 */
export async function getRecommendationsAnalytics(query = {}) {
  const [fillRates, utilization, demandSupply, hotspots] = await Promise.all([
    getFillRatesAnalytics(query),
    getUtilizationAnalytics(query),
    getDemandSupplyAnalytics(query),
    getHotspotsAnalytics(query),
  ]);

  const recommendations = buildRecommendations({
    demandSupply: demandSupply.courses,
    fillRates,
    heatmap: utilization,
    hotspots,
    config: ANALYTICS_CONFIG,
  });

  return {
    term: fillRates.term,
    empty: fillRates.empty && recommendations.length === 0,
    recommendations,
  };
}

/**
 * Exports the requested analytics view (fill-rates, demand-supply, utilization, hotspots, recommendations)
 * as UTF-8 BOM CSV using the shared spreadsheet-safe formatter.
 */
export async function exportAnalyticsCsv(query = {}) {
  const view = normalizeString(query.view || 'fill-rates').toLowerCase();
  const dateTag = new Date().toISOString().slice(0, 10);

  if (view === 'demand-supply') {
    const data = await getDemandSupplyAnalytics(query);
    const headers = [
      'Course Code',
      'Course Name',
      'Component',
      'Total Demand',
      'Forced Demand',
      'Standard-Path Demand',
      'Published Seats',
      'Assigned Seats',
      'Gap (Supply - Demand)',
      'Shortage',
    ];
    const rows = data.courses.flatMap((c) =>
      c.components.map((comp) => [
        c.courseCode,
        c.courseName,
        comp.componentType,
        comp.demand,
        c.forcedDemand,
        c.standardDemand,
        comp.publishedSeats,
        comp.assignedSeats,
        comp.gap,
        comp.shortage,
      ]),
    );
    return {
      csv: formatCsv({ headers, rows }),
      filename: `analytics-demand-supply-${dateTag}.csv`,
    };
  }

  if (view === 'utilization') {
    const data = await getUtilizationAnalytics(query);
    const headers = ['Day', 'Time Block', 'Rooms In Use', 'Total Rooms', 'Utilization (%)', 'Active Rooms'];
    const rows = data.cells.map((cell) => [
      cell.day,
      `${cell.startTime} - ${cell.endTime}`,
      cell.roomsInUseCount,
      cell.totalRoomsCount,
      cell.utilizationPercent,
      cell.roomsInUse.join(' | '),
    ]);
    return {
      csv: formatCsv({ headers, rows }),
      filename: `analytics-room-utilization-${dateTag}.csv`,
    };
  }

  if (view === 'hotspots') {
    const data = await getHotspotsAnalytics(query);
    const headers = [
      'Direction',
      'Course Code',
      'Component',
      'Group',
      'Day',
      'Time',
      'Room',
      'Requests',
      'Pending',
      'Approved',
    ];
    const rows = [
      ...data.mostRequestedFrom.map((r) => [
        'Outgoing (Current Slot)',
        r.courseCode,
        r.componentType,
        r.groupNumber,
        r.day,
        `${r.startTime}-${r.endTime}`,
        r.room,
        r.requestCount,
        r.pendingCount,
        r.approvedCount,
      ]),
      ...data.mostRequestedReplacements.map((r) => [
        `Requested Replacement (${r.source})`,
        r.courseCode,
        r.componentType,
        r.groupNumber,
        r.day,
        r.startTime ? `${r.startTime}-${r.endTime}` : '',
        r.room,
        r.requestCount,
        '',
        '',
      ]),
    ];
    return {
      csv: formatCsv({ headers, rows }),
      filename: `analytics-hotspots-${dateTag}.csv`,
    };
  }

  if (view === 'recommendations') {
    const data = await getRecommendationsAnalytics(query);
    const headers = ['Category', 'Severity', 'Course Code', 'Recommendation', 'Details'];
    const rows = data.recommendations.map((r) => [
      r.category,
      r.severity,
      r.courseCode || '',
      r.title,
      r.detail,
    ]);
    return {
      csv: formatCsv({ headers, rows }),
      filename: `analytics-recommendations-${dateTag}.csv`,
    };
  }

  // Default: fill-rates
  const data = await getFillRatesAnalytics(query);
  const headers = [
    'Course Code',
    'Course Name',
    'Component',
    'Group',
    'Day',
    'Time',
    'Room',
    'Building',
    'Assigned',
    'Capacity',
    'Remaining',
    'Fill Rate (%)',
    'Status',
  ];
  const rows = data.groups.map((g) => [
    g.courseCode,
    g.courseName,
    g.componentType,
    g.groupNumber,
    g.day,
    `${g.startTime}-${g.endTime}`,
    g.room,
    g.building,
    g.assigned,
    g.capacity,
    g.remaining,
    g.utilizationPercent,
    g.statusLabel,
  ]);
  return {
    csv: formatCsv({ headers, rows }),
    filename: `analytics-fill-rates-${dateTag}.csv`,
  };
}
