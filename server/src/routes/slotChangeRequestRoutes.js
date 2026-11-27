import { Router } from 'express';
import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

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

function toObjectIds(values) {
  return [...values]
    .filter((value) => mongoose.isObjectIdOrHexString(String(value)))
    .map((value) => new mongoose.Types.ObjectId(String(value)));
}

router.get('/', authenticate, allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res, next) => {
  try {
    const role = req.user.role;
    const { status, advisorId, courseCode, from, to } = req.query;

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

    const profileQuery = { studentType: /advis/i };

    if (role === ROLES.ADVISOR) {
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

    const profiles = await StudentProfile.find(profileQuery).select('_id user studentId advisor').lean();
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

    const documentUserIds = new Set();
    const documentProfileIds = new Set();
    for (const document of documents) {
      if (document.student) documentUserIds.add(String(document.student));
      if (document.studentProfile) documentProfileIds.add(String(document.studentProfile));
    }

    const [users, documentProfiles] = await Promise.all([
      User.find({ _id: { $in: toObjectIds(documentUserIds) } }).select('fullName').lean(),
      StudentProfile.find({
        $or: [
          { _id: { $in: toObjectIds(documentProfileIds) } },
          { user: { $in: toObjectIds(documentUserIds) } },
        ],
      }).select('user studentId advisor').populate('advisor', 'fullName').lean(),
    ]);

    const userById = new Map(users.map((user) => [String(user._id), user]));
    const profileById = new Map(documentProfiles.map((profile) => [String(profile._id), profile]));
    const profileByUserId = new Map(documentProfiles.map((profile) => [String(profile.user), profile]));

    const requests = documents.map((document) => {
      const studentUserId = String(document.student || '');
      const profileId = String(document.studentProfile || '');
      const user = userById.get(studentUserId);
      const profile = profileById.get(profileId) || profileByUserId.get(studentUserId);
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
        course: {
          courseCode: document.courseCode || null,
          courseName: document.courseName || null,
        },
        componentType: document.componentType || null,
        currentSlot: document.currentSlot || null,
        requestedSlot: document.requestedSlot || null,
        status: document.status || null,
        studentNote: document.studentNote || null,
        responseNote: document.responseNote || null,
        responder: document.responder ? String(document.responder) : null,
        createdAt: document.createdAt || null,
        respondedAt: document.respondedAt || null,
      };
    });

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

export default router;
