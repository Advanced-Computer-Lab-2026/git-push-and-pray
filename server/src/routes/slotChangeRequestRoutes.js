import { Router } from 'express';
import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { AppError } from '../utils/AppError.js';
import { errorResponse, success } from '../utils/apiResponse.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { safeDispatchNotification } from '../services/notificationService.js';
import {
  createSlotChangeRequest,
  listMySlotChangeRequests,
  withdrawSlotChangeRequest,
} from '../services/slotChangeRequestService.js';

const router = Router();
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value, endOfDay = false) {
  if (!value) return null;
  if (!DATE_FORMAT.test(value)) return 'invalid';

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  ));

  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return 'invalid';
  }
  return date;
}

async function getScopedProfiles(req, advisorId) {
  const profileQuery = { studentType: /advis/i };

  if (req.user.role === ROLES.ADVISOR) {
    const currentAdvisorId = String(req.user._id || req.user.id);
    if (!mongoose.isObjectIdOrHexString(currentAdvisorId)) {
      throw new AppError('Invalid advisor ID.', 400);
    }
    profileQuery.advisor = new mongoose.Types.ObjectId(currentAdvisorId);
  } else if (advisorId) {
    if (!mongoose.isObjectIdOrHexString(String(advisorId))) {
      throw new AppError('Invalid advisor ID.', 400);
    }
    profileQuery.advisor = new mongoose.Types.ObjectId(String(advisorId));
  }

  return StudentProfile.find(profileQuery)
    .select('_id user studentId advisor')
    .populate('advisor', 'fullName')
    .lean();
}

async function presentRequest(document) {
  const studentUserId = String(document.student || '');
  const profileId = String(document.studentProfile || '');
  const [user, profile] = await Promise.all([
    studentUserId && mongoose.isObjectIdOrHexString(studentUserId)
      ? User.findById(studentUserId).select('fullName').lean()
      : null,
    profileId && mongoose.isObjectIdOrHexString(profileId)
      ? StudentProfile.findById(profileId).select('user studentId advisor').populate('advisor', 'fullName').lean()
      : studentUserId && mongoose.isObjectIdOrHexString(studentUserId)
        ? StudentProfile.findOne({ user: studentUserId }).select('user studentId advisor').populate('advisor', 'fullName').lean()
        : null,
  ]);

  const advisor = profile?.advisor;
  return {
    id: String(document._id),
    student: studentUserId,
    studentProfile: profileId,
    fullName: user?.fullName || null,
    studentId: profile?.studentId || null,
    advisorId: advisor?._id ? String(advisor._id) : advisor ? String(advisor) : null,
    advisorName: advisor?.fullName || null,
    term: document.term ? String(document.term) : null,
    studentScheduleId: document.studentScheduleId ? String(document.studentScheduleId) : null,
    course: { courseCode: document.courseCode || null, courseName: document.courseName || null },
    courseCode: document.courseCode || null,
    courseName: document.courseName || null,
    componentType: document.componentType || null,
    currentSlot: document.currentSlot || null,
    requestedSlot: document.requestedSlot || null,
    status: document.status || null,
    studentNote: document.studentNote || document.preferenceNote || null,
    responseNote: document.responseNote || document.response?.note || null,
    responder: document.responder || document.response?.respondedBy ? String(document.responder || document.response.respondedBy) : null,
    createdAt: document.createdAt || null,
    respondedAt: document.respondedAt || document.response?.respondedAt || null,
  };
}

function toMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  return match ? (Number(match[1]) * 60) + Number(match[2]) : null;
}

function slotsOverlap(first, second) {
  if (!first?.day || first.day !== second?.day) return false;
  const firstStart = toMinutes(first.startTime);
  const firstEnd = toMinutes(first.endTime);
  const secondStart = toMinutes(second.startTime);
  const secondEnd = toMinutes(second.endTime);
  if ([firstStart, firstEnd, secondStart, secondEnd].some((value) => value === null)) return false;
  return firstStart < secondEnd && secondStart < firstEnd;
}

function sameSlot(first, second) {
  if (!first || !second) return false;
  return String(first.groupNumber || '') === String(second.groupNumber || '') &&
    first.day === second.day &&
    first.startTime === second.startTime &&
    first.endTime === second.endTime;
}

function seatsRemaining(slot) {
  if (slot.capacity == null) return 'Unlimited';
  const capacity = Number(slot.capacity);
  const assigned = Number(slot.assignedStudentsCount ?? 0);
  if (!Number.isFinite(capacity)) return 'Unlimited';
  return Math.max(0, capacity - (Number.isFinite(assigned) ? assigned : 0));
}

function transactionSupported() {
  const topology = mongoose.connection.getClient().topology?.description?.type;
  return topology === 'ReplicaSetWithPrimary' || topology === 'Sharded';
}

async function refreshSlotChangeWorkflow(profileId, session) {
  if (!profileId) return;
  const profile = await StudentProfile.findById(profileId).select('_id user').session(session).lean();
  if (!profile) return;

  const pending = await mongoose.connection.db.collection('slotchangerequests').countDocuments({
    $or: [{ studentProfile: profile._id }, { student: profile.user }],
    status: 'Pending',
  }, { session });

  if (pending === 0) {
    await StudentProfile.updateOne(
      { _id: profile._id },
      { $pull: { pendingRequestTypes: 'Slot Change' }, $set: { workflowStatus: 'Ready for Student Review' } },
      { session },
    );
  }
}

const studentId = (req) => req.user?.id || req.user?._id;

const respond = (res, action, okMessage, fallbackMessage) =>
  action
    .then((data) => success(res, data, okMessage))
    .catch((error) => {
      if (res.headersSent) return undefined;
      return errorResponse(res, error.message || fallbackMessage, error.statusCode || 500, error.data);
    });

router
  .route('/me')
  .post(authenticate, allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    respond(res, createSlotChangeRequest(studentId(req), req.body), 'Slot-change request submitted.', 'Failed to submit the slot-change request.'),
  )
  .get(authenticate, allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    respond(res, listMySlotChangeRequests(studentId(req)), 'Slot-change requests retrieved.', 'Failed to retrieve your slot-change requests.'),
  );

router.post('/me/:id/withdraw', authenticate, allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
  respond(res, withdrawSlotChangeRequest(studentId(req), req.params.id), 'Slot-change request withdrawn.', 'Failed to withdraw the request.'),
);

router.get('/', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res, next) => {
  try {
    const { status, advisorId, courseCode, from, to, q } = req.query;
    const search = typeof q === 'string' ? q.trim().toLowerCase() : '';

    const fromDate = parseDate(from);
    const toDate = parseDate(to, true);
    if (fromDate === 'invalid' || toDate === 'invalid') {
      throw new AppError('Date must be in YYYY-MM-DD format.', 400);
    }

    const allowedStatuses = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
    const query = {};

    if (status) {
      if (!allowedStatuses.includes(status)) {
        throw new AppError('Invalid request status.', 400);
      }
      query.status = status;
    }

    if (courseCode) query.courseCode = String(courseCode).trim();

    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) query.createdAt.$gte = fromDate;
      if (toDate) query.createdAt.$lte = toDate;
    }

    const profiles = await getScopedProfiles(req, advisorId);
    const profileIds = profiles.map((profile) => profile._id);
    const userIds = profiles.map((profile) => profile.user).filter(Boolean);

    if (profileIds.length === 0) {
      return success(res, { requests: [], advisors: [], courseCodes: [] }, 'Slot-change requests retrieved successfully.');
    }

    query.$or = [
      { studentProfile: { $in: profileIds } },
      { student: { $in: userIds } },
    ];

    const documents = await mongoose.connection.db
      .collection('slotchangerequests')
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    let requests = await Promise.all(documents.map((document) => presentRequest(document)));

    if (search) {
      requests = requests.filter((request) => {
        const studentId = String(request.studentId || '').trim().toLowerCase();
        const fullName = String(request.fullName || '').trim().toLowerCase();
        const requestCourseCode = String(request.course?.courseCode || '').trim().toLowerCase();

        return (studentId && studentId === search) ||
          (fullName && fullName.includes(search)) ||
          (requestCourseCode && requestCourseCode.includes(search));
      });
    }

    const advisorMap = new Map();
    const courseCodes = new Set();
    for (const request of requests) {
      if (request.course.courseCode) courseCodes.add(request.course.courseCode);
      if (request.advisorId && !advisorMap.has(request.advisorId)) {
        advisorMap.set(request.advisorId, request.advisorName || request.advisorId);
      }
    }

    return success(res, {
      requests,
      advisors: [...advisorMap].map(([id, fullName]) => ({ id, fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName)),
      courseCodes: [...courseCodes].sort((a, b) => a.localeCompare(b)),
    }, 'Slot-change requests retrieved successfully.');
  } catch (error) {
    return next(error);
  }
});

router.get('/:requestId', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(String(req.params.requestId))) {
      throw new AppError('Invalid slot-change request ID.', 400);
    }

    const document = await mongoose.connection.db
      .collection('slotchangerequests')
      .findOne({ _id: new mongoose.Types.ObjectId(String(req.params.requestId)) });

    if (!document) {
      throw new AppError('Slot-change request not found.', 404);
    }

    const profiles = await getScopedProfiles(req);
    const profileIds = new Set(profiles.map((profile) => String(profile._id)));
    const userIds = new Set(profiles.map((profile) => String(profile.user)).filter(Boolean));

    const belongsToScope =
      (document.studentProfile && profileIds.has(String(document.studentProfile))) ||
      (document.student && userIds.has(String(document.student)));

    if (!belongsToScope) {
      throw new AppError('Slot-change request not found.', 404);
    }

    const request = await presentRequest(document);
    return success(res, { request }, 'Slot-change request retrieved successfully.');
  } catch (error) {
    return next(error);
  }
});

router.get('/:requestId/alternatives', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(String(req.params.requestId))) {
      throw new AppError('Invalid slot-change request ID.', 400);
    }

    const requestId = new mongoose.Types.ObjectId(String(req.params.requestId));
    const document = await mongoose.connection.db.collection('slotchangerequests').findOne({ _id: requestId });
    if (!document) throw new AppError('Slot-change request not found.', 404);

    const profiles = await getScopedProfiles(req);
    const profileIds = new Set(profiles.map((profile) => String(profile._id)));
    const userIds = new Set(profiles.map((profile) => String(profile.user)).filter(Boolean));
    const belongsToScope =
      (document.studentProfile && profileIds.has(String(document.studentProfile))) ||
      (document.student && userIds.has(String(document.student)));
    if (!belongsToScope) throw new AppError('Slot-change request not found.', 404);

    const courseCode = document.course?.courseCode || document.courseCode;
    const componentType = document.componentType;
    const current = document.currentSlot || null;

    let offering = null;
    if (courseCode && mongoose.isObjectIdOrHexString(String(document.term))) {
      const courseOfferings = await CourseOffering.find({
        term: new mongoose.Types.ObjectId(String(document.term)),
        published: true,
      }).populate('course', 'code name').lean();
      offering = courseOfferings.find((entry) => String(entry.course?.code || '') === String(courseCode)) || null;
    }

    let schedule = null;
    if (document.studentProfile) {
      schedule = await StudentSchedule.findOne({
        studentProfile: document.studentProfile,
        status: 'Processed',
        ...(mongoose.isObjectIdOrHexString(String(document.term)) ? { termId: document.term } : {}),
      }).lean();
    }
    if (!schedule && document.student) {
      schedule = await StudentSchedule.findOne({
        student: document.student,
        status: 'Processed',
        ...(mongoose.isObjectIdOrHexString(String(document.term)) ? { termId: document.term } : {}),
      }).lean();
    }

    const scheduleSlots = (schedule?.courses || []).flatMap((course) =>
      (course.slots || []).map((slot) => ({
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
      })),
    );

    const offeringSlots = offering?.slots || [];
    const currentOfferingSlot = current
      ? offeringSlots.find((slot) =>
          slot.componentType === componentType &&
          String(slot.groupNumber) === String(current.groupNumber) &&
          slot.day === current.day &&
          slot.startTime === current.startTime &&
          slot.endTime === current.endTime,
        )
      : null;

    const alternatives = offeringSlots
      .filter((slot) => slot.componentType === componentType)
      .filter((slot) => !sameSlot(slot, current))
      .map((slot) => {
        const clash = scheduleSlots
          .filter((scheduledSlot) => !sameSlot(scheduledSlot, current))
          .some((scheduledSlot) => slotsOverlap(slot, scheduledSlot));
        return {
          id: String(slot._id),
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          location: slot.location,
          seatsRemaining: seatsRemaining(slot),
          clash,
        };
      });

    return success(res, {
      current: current ? {
        groupNumber: current.groupNumber,
        day: current.day,
        startTime: current.startTime,
        endTime: current.endTime,
        room: current.room,
        seatsRemaining: currentOfferingSlot ? seatsRemaining(currentOfferingSlot) : null,
      } : null,
      alternatives,
    }, 'Slot-change alternatives retrieved successfully.');
  } catch (error) {
    return next(error);
  }
});

router.patch('/:requestId/decision', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(String(req.params.requestId))) {
      throw new AppError('Invalid slot-change request ID.', 400);
    }

    const decision = String(req.body?.decision || '').trim().toLowerCase();
    if (!['approve', 'reject'].includes(decision)) {
      throw new AppError('Decision must be approve or reject.', 400);
    }

    const responseNote = typeof req.body?.responseNote === 'string' ? req.body.responseNote.trim() : '';
    const replacementSlotId = req.body?.replacementSlotId;
    if (decision === 'approve' && !replacementSlotId) {
      throw new AppError('replacementSlotId is required to approve.', 400);
    }

    if (!transactionSupported()) {
      throw new AppError('MongoDB transactions are not available on this server.', 503);
    }

    const requestId = new mongoose.Types.ObjectId(String(req.params.requestId));
    let result;
    let studentUserId = null;
    let scheduleId = null;

    await mongoose.connection.transaction(async (session) => {
      const collection = mongoose.connection.db.collection('slotchangerequests');
      const document = await collection.findOne({ _id: requestId }, { session });
      if (!document) throw new AppError('Slot-change request not found.', 404);
      studentUserId = document.student ? String(document.student) : null;
      scheduleId = document.schedule ? String(document.schedule) : null;

      const profiles = await getScopedProfiles(req);
      const profileIds = new Set(profiles.map((profile) => String(profile._id)));
      const userIds = new Set(profiles.map((profile) => String(profile.user)).filter(Boolean));
      const belongsToScope =
        (document.studentProfile && profileIds.has(String(document.studentProfile))) ||
        (document.student && userIds.has(String(document.student)));
      if (!belongsToScope) throw new AppError('Slot-change request not found.', 404);

      if (document.status !== 'Pending') {
        throw new AppError('Only a Pending slot-change request can be decided.', 409);
      }

      const responder = req.user._id || req.user.id;
      const respondedAt = new Date();

      if (decision === 'reject') {
        await collection.updateOne(
          { _id: requestId, status: 'Pending' },
          { $set: { status: 'Rejected', responder, responseNote, respondedAt } },
          { session },
        );
        await refreshSlotChangeWorkflow(document.studentProfile, session);
        result = { status: 'Rejected', responder: String(responder), responseNote, respondedAt };
        return;
      }

      if (!mongoose.isObjectIdOrHexString(String(replacementSlotId))) {
        throw new AppError('Invalid replacementSlotId.', 400);
      }

      const courseCode = document.course?.courseCode || document.courseCode;
      const componentType = document.componentType;
      const termId = document.term;
      if (!courseCode || !termId) {
        throw new AppError('The slot-change request is missing its course or term.', 400);
      }

      const termOfferings = await CourseOffering.find({
        term: termId,
        published: true,
      }).populate('course', 'code name').session(session).lean();
      const offering = termOfferings.find((entry) => String(entry.course?.code || '') === String(courseCode)) || null;

      if (!offering) {
        throw new AppError('No published offering was found for this request.', 400);
      }

      const replacementId = new mongoose.Types.ObjectId(String(replacementSlotId));
      const replacement = (offering.slots || []).find((slot) =>
        String(slot._id) === String(replacementId) && slot.componentType === componentType,
      );
      if (!replacement) {
        throw new AppError('The replacement slot is invalid for this course and component type.', 400);
      }

      if (replacement.capacity != null) {
        const assigned = Number(replacement.assignedStudentsCount ?? 0);
        if (Number(replacement.capacity) - (Number.isFinite(assigned) ? assigned : 0) <= 0) {
          throw new AppError('No seats left.', 409);
        }
      }

      const current = document.currentSlot;
      const oldSlot = (offering.slots || []).find((slot) =>
        slot.componentType === componentType &&
        String(slot.groupNumber) === String(current?.groupNumber) &&
        slot.day === current?.day &&
        slot.startTime === current?.startTime &&
        slot.endTime === current?.endTime,
      );
      if (!oldSlot) {
        throw new AppError('The current slot was not found in the published offering.', 400);
      }

      let schedule = null;
      if (document.studentProfile) {
        schedule = await StudentSchedule.findOne({
          studentProfile: document.studentProfile,
          termId,
        }).session(session);
      }
      if (!schedule && document.student) {
        schedule = await StudentSchedule.findOne({ student: document.student, termId }).session(session);
      }
      if (!schedule) {
        throw new AppError('The completed student schedule was not found.', 409);
      }

      const scheduledSlots = (schedule.courses || []).flatMap((course) =>
        (course.slots || []).map((slot) => ({
          courseCode: course.courseCode,
          type: slot.type,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room,
        })),
      );

      const clash = scheduledSlots
        .filter((slot) => !sameSlot(slot, current))
        .some((slot) => slotsOverlap(replacement, slot));
      if (clash) {
        throw new AppError('The replacement slot clashes with another slot in the student schedule.', 409);
      }

      if (String(oldSlot._id) === String(replacement._id)) {
        throw new AppError('The replacement slot must differ from the current slot.', 400);
      }

      if (Number(oldSlot.assignedStudentsCount ?? 0) <= 0) {
        throw new AppError('The current slot has no assigned seat to release.', 409);
      }

      const oldUpdate = await CourseOffering.findOneAndUpdate(
        { _id: offering._id, 'slots._id': oldSlot._id },
        { $inc: { 'slots.$.assignedStudentsCount': -1 } },
        { new: true, session },
      ).lean();
      if (!oldUpdate) throw new AppError('The current slot could not be updated.', 409);

      const newUpdate = await CourseOffering.findOneAndUpdate(
        { _id: offering._id, 'slots._id': replacement._id },
        { $inc: { 'slots.$.assignedStudentsCount': 1 } },
        { new: true, session },
      ).lean();
      if (!newUpdate) throw new AppError('The replacement slot could not be updated.', 409);

      let replaced = false;
      for (const course of schedule.courses || []) {
        if (String(course.courseCode) !== String(courseCode)) continue;
        for (let index = 0; index < (course.slots || []).length; index += 1) {
          const slot = course.slots[index];
          const matches = slot.type === componentType &&
            String(slot.groupNumber) === String(current?.groupNumber) &&
            slot.day === current?.day &&
            slot.startTime === current?.startTime &&
            slot.endTime === current?.endTime;
          if (matches) {
            course.slots[index] = {
              type: replacement.componentType,
              groupNumber: replacement.groupNumber,
              day: replacement.day,
              startTime: replacement.startTime,
              endTime: replacement.endTime,
              room: replacement.location,
              instructor: slot.instructor || '',
            };
            replaced = true;
          }
        }
      }
      if (!replaced) {
        throw new AppError('The current slot was not found in the completed student schedule.', 409);
      }

      schedule.status = 'Ready for Student Review';
      await schedule.save({ session });

      await collection.updateOne(
        { _id: requestId, status: 'Pending' },
        { $set: {
          status: 'Approved',
          responder,
          responseNote,
          respondedAt,
          replacementSlotId: replacement._id,
          replacementSlot: {
            groupNumber: replacement.groupNumber,
            day: replacement.day,
            startTime: replacement.startTime,
            endTime: replacement.endTime,
            room: replacement.location,
          },
        } },
        { session },
      );

      await refreshSlotChangeWorkflow(document.studentProfile, session);
      result = {
        status: 'Approved',
        responder: String(responder),
        responseNote,
        respondedAt,
        replacementSlotId: String(replacement._id),
      };
    });

    // Req 117: the advising student is notified once the decision is saved.
    if (studentUserId && scheduleId) {
      await safeDispatchNotification({
        eventType: result.status === 'Approved'
          ? NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_APPROVED
          : NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_REJECTED,
        recipientId: studentUserId,
        resourceId: scheduleId,
      });
    }

    return success(res, { decision: result }, 'Slot-change request decision saved successfully.');
  } catch (error) {
    return next(error);
  }
});

export default router;
