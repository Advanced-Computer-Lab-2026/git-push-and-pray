import mongoose from 'mongoose';
import { RISK_CONFIG, RISK_LEVELS } from '../config/riskConfig.js';
import { SCHEDULE_STATUS } from '../constants/scheduleStatus.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import RiskReview from '../models/RiskReview.js';
import RiskSnapshot from '../models/RiskSnapshot.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedulingPreference from '../models/StudentSchedulingPreference.js';
import User from '../models/User.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import { AppError } from '../utils/AppError.js';
import { isFailingGrade, PASS_PERCENTAGE } from '../utils/transcript.js';
import {
  buildCourseGraphFromCourses,
  computeStudentProgressFromData,
  getUnlocksFromGraph,
  resolveRelevantTerm,
  resolveStudentProfile,
} from './academicProgress/index.js';
import { getBachelorEligibility } from './advisingOverviewService.js';
import { computeRisk } from './riskScoringService.js';

const MAKEUP_SEASONS = { 'first-makeup': 'First Makeup', 'second-makeup': 'Second Makeup' };
const RISK_CACHE_TTL_MS = 15_000;

let riskEntriesCache = null;
let riskEntriesCacheExpiresAt = 0;
let riskEntriesInFlight = null;
let riskCacheGeneration = 0;

function invalidateRiskEntriesCache() {
  riskCacheGeneration += 1;
  riskEntriesCache = null;
  riskEntriesCacheExpiresAt = 0;
}

function dateKeyFor(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const k = keyFn(item);
    if (!k) continue;
    const arr = map.get(k);
    if (arr) arr.push(item);
    else map.set(k, [item]);
  }
  return map;
}

function computeGpaTrend(profile, results) {
  const history = Array.isArray(profile?.probationSemesterHistory) ? profile.probationSemesterHistory : [];
  if (history.length >= 2) {
    const sorted = [...history].sort((a, b) => new Date(a.termEnd) - new Date(b.termEnd));
    const prev = Number(sorted[sorted.length - 2].gpa);
    const curr = Number(sorted[sorted.length - 1].gpa);
    if (Number.isFinite(prev) && Number.isFinite(curr)) {
      const delta = curr - prev;
      return { gpaWorsened: delta >= RISK_CONFIG.thresholds.gpaWorsenDelta, gpaDelta: Number(delta.toFixed(2)) };
    }
  }
  // Fallback: check if current GPA is noticeably worse than early passed terms (no heavy assumptions)
  if (history.length === 1 && profile?.gpa != null) {
    const delta = Number(profile.gpa) - Number(history[0].gpa);
    if (Number.isFinite(delta) && delta >= RISK_CONFIG.thresholds.gpaWorsenDelta) {
      return { gpaWorsened: true, gpaDelta: Number(delta.toFixed(2)) };
    }
  }
  void results;
  return { gpaWorsened: false, gpaDelta: 0 };
}

function buildResultsForStudent(enrollments = [], records = []) {
  const enrolledKeys = new Set(
    enrollments
      .filter((e) => e.status === 'completed' && e.course && e.term)
      .map((e) => `${e.course._id}:${e.term._id}`),
  );

  const results = enrollments
    .filter((e) => e.status === 'completed' && e.course && e.term)
    .map((e) => ({
      course: e.course,
      academicYear: e.term.academicYear,
      season: e.term.season,
      term: `${e.term.season} ${e.term.academicYear}`,
      termId: String(e.term._id),
      grade: e.grade || '',
      passed: !isFailingGrade(e.grade),
    }));

  for (const record of records) {
    if (!record.course || !record.term || record.gradePercentage == null) continue;
    if (record.attemptType === 'regular' && enrolledKeys.has(`${record.course._id}:${record.term._id}`)) continue;
    const season = MAKEUP_SEASONS[record.attemptType] || record.term.season;
    results.push({
      course: record.course,
      academicYear: record.term.academicYear,
      season,
      term: `${season} ${record.term.academicYear}`,
      termId: String(record.term._id),
      grade: `${record.gradePercentage}%`,
      passed: record.gradePercentage >= PASS_PERCENTAGE,
    });
  }

  return results;
}

function buildMandatoryCandidates(records = [], approvedRemovals = []) {
  const approvedSet = new Set((approvedRemovals || []).map(String));
  const byCourse = new Map();
  for (const record of records) {
    if (!record.course || approvedSet.has(String(record.course._id))) continue;
    const reasons = [...new Set(record.mandatoryReasons || [])];
    if (!reasons.length) continue;
    const cid = String(record.course._id);
    const existing = byCourse.get(cid) || { ...record.course, mandatoryReasons: [] };
    for (const r of reasons) {
      if (!existing.mandatoryReasons.includes(r)) existing.mandatoryReasons.push(r);
    }
    byCourse.set(cid, existing);
  }
  return [...byCourse.values()];
}

function resolveScheduleStatus(profile, latestSchedule) {
  if (latestSchedule?.status === SCHEDULE_STATUS.PROCESSED) return 'Processed';
  if (latestSchedule?.status === SCHEDULE_STATUS.READY) return 'Ready for Student Review';
  if (latestSchedule?.status === SCHEDULE_STATUS.DRAFT) {
    return latestSchedule.reopenedAt ? 'Reopened' : 'Draft';
  }
  return profile.workflowStatus || profile.scheduleStatus || 'Not Started';
}

function isDeadlineNearOrPassed(term) {
  const deadline = term?.dates?.advisingDeadline ? new Date(term.dates.advisingDeadline) : null;
  if (!deadline || Number.isNaN(deadline.getTime())) return false;
  const msUntil = deadline.getTime() - Date.now();
  return msUntil <= RISK_CONFIG.thresholds.advisingDeadlineWarningDays * 24 * 60 * 60 * 1000;
}

async function computeAllStudentRisksFresh() {
  const activeStudents = await User.find({ role: 'advising-student', accountStatus: 'active' })
    .select('fullName email role accountStatus')
    .lean();

  if (activeStudents.length === 0) return [];

  const userIds = activeStudents.map((u) => u._id);
  const profiles = await StudentProfile.find({ user: { $in: userIds } })
    .populate('advisor', 'fullName email')
    .lean();

  if (profiles.length === 0) return [];

  const userById = new Map(activeStudents.map((u) => [String(u._id), u]));
  const profileIds = profiles.map((p) => p._id);

  const [
    term,
    allCourses,
    enrollments,
    courseRecords,
    schedules,
    extraRequests,
    failedPayments,
    deferredCharges,
    acceptedPlans,
    exitExams,
    pendingSlotChanges,
    submittedPrefs,
    reviews,
    snapshots,
  ] = await Promise.all([
    resolveRelevantTerm(),
    Course.find({}).select('code codeKey name creditHours courseType major faculty recommendedSemester additionalCohorts offeringSeason offeringSeasons prerequisites').lean(),
    Enrollment.find({ student: { $in: userIds }, status: { $in: ['completed', 'registered'] } })
      .populate('course', 'code name creditHours')
      .populate('term', 'season academicYear')
      .lean(),
    CourseRecord.find({ student: { $in: profileIds } })
      .populate('course', 'code name creditHours courseType recommendedSemester')
      .populate('term', 'season academicYear')
      .lean(),
    Schedule.find({ student: { $in: profileIds } }).sort({ updatedAt: -1 }).lean(),
    ExtraHoursRequest.find({ studentProfile: { $in: profileIds } }).select('studentProfile status').lean(),
    ExtraHoursPayment.find({ studentProfile: { $in: profileIds }, status: { $in: ['failed', 'paid'] } })
      .select('studentProfile request status')
      .lean(),
    ExtraHoursDeferredCharge.find({ studentProfile: { $in: profileIds }, status: 'outstanding' })
      .select('studentProfile')
      .lean(),
    GraduationPlan.find({ student: { $in: profileIds }, status: 'Accepted' }).select('student').lean(),
    ExitExamRequest.find({ student: { $in: profileIds }, status: { $in: ['Pending', 'Approved'] } }).select('student').lean(),
    SlotChangeRequest.find({ studentProfile: { $in: profileIds }, status: 'Pending' }).select('studentProfile').lean(),
    StudentSchedulingPreference.find({ student: { $in: userIds }, status: 'submitted' }).select('student').lean(),
    RiskReview.find({ studentProfile: { $in: profileIds } }).lean(),
    RiskSnapshot.find({ studentProfile: { $in: profileIds } }).sort({ dateKey: -1 }).lean(),
  ]);

  const enrollmentsByUser = groupBy(enrollments, (e) => String(e.student));
  const recordsByProfile = groupBy(courseRecords, (r) => String(r.student));
  const schedulesByProfile = groupBy(schedules, (s) => String(s.student));
  const extraReqByProfile = groupBy(extraRequests, (r) => String(r.studentProfile));
  const paymentsByProfile = groupBy(failedPayments, (p) => String(p.studentProfile));
  const deferredByProfile = groupBy(deferredCharges, (d) => String(d.studentProfile));
  const acceptedPlanProfiles = new Set(acceptedPlans.map((p) => String(p.student)));
  const exitExamProfiles = new Set(exitExams.map((e) => String(e.student)));
  const slotChangesByProfile = groupBy(pendingSlotChanges, (s) => String(s.studentProfile));
  const prefUsers = new Set(submittedPrefs.map((p) => String(p.student)));
  const reviewByProfile = new Map(reviews.map((r) => [String(r.studentProfile), r]));
  const snapshotsByProfile = groupBy(snapshots, (s) => String(s.studentProfile));

  const graphCache = new Map();
  const getGraphForMajor = (major) => {
    const key = String(major || 'All');
    if (!graphCache.has(key)) graphCache.set(key, buildCourseGraphFromCourses(allCourses, key));
    return graphCache.get(key);
  };

  const deadlineNear = isDeadlineNearOrPassed(term);
  const todayKey = dateKeyFor();
  const sevenDaysAgoKey = dateKeyFor(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
  const snapshotOps = [];
  const entries = [];

  for (const profile of profiles) {
    const userId = String(profile.user);
    const profileId = String(profile._id);
    const user = userById.get(userId);
    if (!user) continue;

    const studentEnrollments = enrollmentsByUser.get(userId) || [];
    const studentRecords = recordsByProfile.get(profileId) || [];
    const results = buildResultsForStudent(studentEnrollments, studentRecords);
    const mandatoryCandidates = buildMandatoryCandidates(studentRecords, profile.approvedMandatoryCourseRemovals);

    const currentCourses = studentEnrollments
      .filter((e) => e.status === 'registered' && e.course)
      .map((e) => ({
        courseId: String(e.course._id),
        code: e.course.code,
        name: e.course.name,
        creditHours: e.course.creditHours,
      }));

    const progress = computeStudentProgressFromData({
      profile,
      user,
      results,
      currentCourses,
      mandatoryCandidates,
      majorCourses: allCourses,
    });

    const graph = getGraphForMajor(profile.major);
    const blockingFailedCourses = progress.failedCourses
      .map((failedCourse) => {
        const unlocks = getUnlocksFromGraph(graph, failedCourse.code);
        return unlocks.codes.length > 0
          ? { code: failedCourse.code, blocksCount: unlocks.codes.length }
          : null;
      })
      .filter(Boolean);

    // Count max failed courses in a single term
    const failsPerTerm = new Map();
    for (const r of results) {
      if (!r.passed && r.term) {
        failsPerTerm.set(r.term, (failsPerTerm.get(r.term) || 0) + 1);
      }
    }
    const maxFailedInSingleSeason = failsPerTerm.size > 0 ? Math.max(...failsPerTerm.values()) : 0;

    // Payments: count failed payments whose request does NOT have a later paid payment
    const studentPayments = paymentsByProfile.get(profileId) || [];
    const paidRequests = new Set(studentPayments.filter((p) => p.status === 'paid').map((p) => String(p.request)));
    const failedUnretriedRequests = new Set(
      studentPayments.filter((p) => p.status === 'failed' && !paidRequests.has(String(p.request))).map((p) => String(p.request)),
    );

    const studentExtraReqs = extraReqByProfile.get(profileId) || [];
    const awaitingPaymentChoiceCount = studentExtraReqs.filter((r) => r.status === 'Awaiting Payment Choice').length;
    const latestSchedule = (schedulesByProfile.get(profileId) || [])[0] || null;
    const scheduleStatus = resolveScheduleStatus(profile, latestSchedule);
    const { gpaWorsened, gpaDelta } = computeGpaTrend(profile, results);

    let bachelorEligibility = null;
    if (progress.currentSemester >= RISK_CONFIG.thresholds.bachelorCheckMinSemester) {
      bachelorEligibility = await getBachelorEligibility(profile, results, allCourses);
    }

    const facts = {
      gpa: progress.gpa,
      currentSemester: progress.currentSemester,
      consecutiveProbationSemesters: progress.consecutiveProbationSemesters,
      onProbation: progress.isProbation,
      gpaWorsened,
      gpaDelta,
      failedCoursesCount: progress.failedCourses.length,
      maxFailedInSingleSeason,
      blockingFailedCourses,
      unattendedCoursesCount: progress.unattendedCourses.length,
      completedHours: progress.completedHours,
      remainingCoursesCount: progress.remainingCourses.length,
      degreeCompleted: progress.remainingCourses.length === 0,
      canGraduateWithinYear: Boolean(profile.graduatingWithinYear),
      hasAcceptedGraduationPlan: acceptedPlanProfiles.has(profileId),
      hasExitExamRequest: exitExamProfiles.has(profileId),
      scheduleStatus,
      advisingDeadlineNearOrPassed: deadlineNear,
      pendingSlotChangeCount: (slotChangesByProfile.get(profileId) || []).length,
      hasSubmittedPreferences: prefUsers.has(userId),
      awaitingPaymentChoiceCount,
      failedPaymentNotRetriedCount: failedUnretriedRequests.size,
      outstandingDeferredChargeCount: (deferredByProfile.get(profileId) || []).length,
      bachelorEligibility,
    };

    const risk = computeRisk(facts);

    const history = snapshotsByProfile.get(profileId) || [];
    const priorSnapshot = history.find((s) => s.dateKey < todayKey) || null;
    const scoreDelta = priorSnapshot ? risk.score - priorSnapshot.score : 0;
    const trend = !priorSnapshot ? 'new' : scoreDelta > 0 ? 'up' : scoreDelta < 0 ? 'down' : 'flat';
    const weekAnchor = history.find((s) => s.dateKey >= sevenDaysAgoKey && s.dateKey < todayKey && s.level !== 'Critical');
    const newlyCriticalThisWeek = risk.level === 'Critical' && Boolean(weekAnchor);

    snapshotOps.push({
      updateOne: {
        filter: { studentProfile: profile._id, dateKey: todayKey },
        update: { $set: { score: risk.score, level: risk.level, signalKeys: risk.signalKeys } },
        upsert: true,
      },
    });

    const reviewDoc = reviewByProfile.get(profileId) || null;
    const now = new Date();
    const snoozed = Boolean(reviewDoc?.snoozeUntil && new Date(reviewDoc.snoozeUntil) > now);

    entries.push({
      student: {
        id: userId,
        profileId,
        studentId: profile.studentId,
        fullName: user.fullName,
        email: user.email,
        major: profile.major,
        faculty: profile.faculty || '',
        currentSemester: progress.currentSemester,
        gpa: progress.gpa,
        standing: progress.standing,
        advisor: profile.advisor
          ? { id: String(profile.advisor._id), fullName: profile.advisor.fullName, email: profile.advisor.email }
          : null,
        scheduleStatus,
      },
      score: risk.score,
      level: risk.level,
      topReasons: risk.topReasons,
      breakdown: risk.breakdown,
      signalKeys: risk.signalKeys,
      trend,
      scoreDelta,
      newlyCriticalThisWeek,
      lastUpdatedAt: todayKey,
      review: reviewDoc
        ? {
            reviewedBy: String(reviewDoc.reviewedBy),
            reviewerName: reviewDoc.reviewerName,
            reviewerRole: reviewDoc.reviewerRole,
            note: reviewDoc.note,
            snoozeUntil: reviewDoc.snoozeUntil,
            reviewedAt: reviewDoc.reviewedAt,
            snoozed,
          }
        : null,
    });
  }

  if (snapshotOps.length > 0) {
    await RiskSnapshot.bulkWrite(snapshotOps, { ordered: false }).catch(() => {});
  }

  entries.sort((a, b) => b.score - a.score || a.student.fullName.localeCompare(b.student.fullName));
  return entries;
}

export async function computeAllStudentRisks() {
  if (riskEntriesCache && riskEntriesCacheExpiresAt > Date.now()) return riskEntriesCache;

  const generation = riskCacheGeneration;
  if (riskEntriesInFlight?.generation === generation) return riskEntriesInFlight.promise;

  const promise = computeAllStudentRisksFresh();
  riskEntriesInFlight = { generation, promise };
  try {
    const entries = await promise;
    if (riskCacheGeneration === generation) {
      riskEntriesCache = entries;
      riskEntriesCacheExpiresAt = Date.now() + RISK_CACHE_TTL_MS;
    }
    return entries;
  } finally {
    if (riskEntriesInFlight?.promise === promise) riskEntriesInFlight = null;
  }
}

export async function listStudentRisks({
  level = null,
  advisorId = null,
  major = null,
  signal = null,
  search = '',
  includeSnoozed = true,
  page = 1,
  limit = 20,
} = {}) {
  const allEntries = await computeAllStudentRisks();

  const filtered = allEntries.filter((entry) => {
    if (!includeSnoozed && entry.review?.snoozed) return false;
    if (level && entry.level.toLowerCase() !== String(level).toLowerCase()) return false;
    if (advisorId && String(entry.student.advisor?.id || '') !== String(advisorId)) return false;
    if (major && String(entry.student.major || '').toLowerCase() !== String(major).toLowerCase()) return false;
    if (signal && !entry.signalKeys.includes(String(signal))) return false;
    if (search) {
      const q = String(search).trim().toLowerCase();
      const hay = `${entry.student.fullName} ${entry.student.studentId} ${entry.student.email}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const start = (safePage - 1) * safeLimit;
  const items = filtered.slice(start, start + safeLimit);

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
  };
}

export async function getRiskSummary({ advisorId = null, major = null, level = null } = {}) {
  const allEntries = await computeAllStudentRisks();
  const scoped = allEntries.filter((entry) => {
    if (advisorId && String(entry.student.advisor?.id || '') !== String(advisorId)) return false;
    if (major && String(entry.student.major || '').toLowerCase() !== String(major).toLowerCase()) return false;
    return true;
  });

  const byLevel = Object.fromEntries(RISK_LEVELS.map((l) => [l, 0]));
  for (const entry of scoped) byLevel[entry.level] = (byLevel[entry.level] || 0) + 1;

  // Level cards always show every level; the signals and counts below follow the selected level.
  const levelKey = level ? String(level).toLowerCase() : null;
  const focused = levelKey ? scoped.filter((entry) => entry.level.toLowerCase() === levelKey) : scoped;
  const signalCounts = new Map();
  let newlyCriticalThisWeekCount = 0;

  for (const entry of focused) {
    if (entry.newlyCriticalThisWeek) newlyCriticalThisWeekCount += 1;
    for (const item of entry.breakdown) {
      const existing = signalCounts.get(item.key) || { key: item.key, label: item.label, count: 0 };
      existing.count += 1;
      signalCounts.set(item.key, existing);
    }
  }

  const topSignals = [...signalCounts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 6);

  return {
    totalStudents: scoped.length,
    focusedStudents: focused.length,
    level: levelKey ? RISK_LEVELS.find((l) => l.toLowerCase() === levelKey) || level : null,
    byLevel,
    topSignals,
    newlyCriticalThisWeekCount,
  };
}

export async function getStudentRiskDetail(studentId) {
  const profile = await resolveStudentProfile(studentId);
  if (profile.user.role !== 'advising-student') {
    throw new AppError('Risk Radar applies to advising students only.', 404);
  }
  const allEntries = await computeAllStudentRisks();
  const match = allEntries.find((entry) => entry.student.profileId === String(profile._id));
  if (!match) {
    throw new AppError('Student risk profile not found.', 404);
  }
  return match;
}

export async function acknowledgeStudentRisk(studentId, reviewer, { note = '', snoozeUntil = null } = {}) {
  const profile = await resolveStudentProfile(studentId);
  if (profile.user.role !== 'advising-student') {
    throw new AppError('Risk Radar applies to advising students only.', 404);
  }

  const cleanNote = String(note ?? '').trim();
  if (cleanNote.length > 1000) {
    throw new AppError('Review note must be 1000 characters or fewer.', 400);
  }

  let parsedSnooze = null;
  if (snoozeUntil !== null && snoozeUntil !== undefined && snoozeUntil !== '') {
    parsedSnooze = new Date(snoozeUntil);
    if (Number.isNaN(parsedSnooze.getTime())) {
      throw new AppError('snoozeUntil must be a valid date.', 400);
    }
  }

  const reviewerId = reviewer?.id || reviewer?._id;
  if (!reviewerId || !mongoose.isValidObjectId(reviewerId)) {
    throw new AppError('Valid reviewer identity is required.', 401);
  }

  await RiskReview.findOneAndUpdate(
    { studentProfile: profile._id },
    {
      $set: {
        student: profile.user._id,
        reviewedBy: reviewerId,
        reviewerName: reviewer.fullName || reviewer.email || 'Staff',
        reviewerRole: reviewer.role || '',
        note: cleanNote,
        snoozeUntil: parsedSnooze,
        reviewedAt: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true },
  );

  invalidateRiskEntriesCache();
  return getStudentRiskDetail(String(profile._id));
}
