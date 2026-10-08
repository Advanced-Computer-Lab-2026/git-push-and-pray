import { AppError } from '../utils/AppError.js';
import StudentProfile from '../models/StudentProfile.js';
import mongoose from 'mongoose';

const FILTER_VOCABULARIES = {
  major: ['CS', 'DMET'],
  advisingReason: [
    'probation',
    'more than two failed courses in a season',
    'unattended courses',
    'undeclared CS or DMET major',
    'transfer from another major/university'
  ],
  scheduleStatus: ['Not Started', 'Draft', 'Ready for Student Review', 'Processed', 'Reopened'],
  pendingRequestType: ['Slot Change', 'Mandatory Course Removal', 'Extra Hours', 'Exit Exam', 'Graduation Plan']
};

export const advisorController = {
  async getAdvisingStudents(req, res, next) {
    try {
      let { page = 1, limit = 20, q, advisorId, major, advisingReason, scheduleStatus, pendingRequestType } = req.query;

      // Coerce query params to strings to prevent NoSQL injection
      page = Math.max(1, parseInt(String(page)));
      limit = Math.min(100, Math.max(1, parseInt(String(limit))));
      q = q ? String(q).trim() : undefined;
      advisorId = advisorId ? String(advisorId).trim() : undefined;
      major = major ? String(major).trim() : undefined;
      advisingReason = advisingReason ? String(advisingReason).trim() : undefined;
      scheduleStatus = scheduleStatus ? String(scheduleStatus).trim() : undefined;
      pendingRequestType = pendingRequestType ? String(pendingRequestType).trim() : undefined;

      // Validate filter vocabularies
      if (major && !FILTER_VOCABULARIES.major.includes(major)) {
        return next(new AppError(`Invalid major: ${major}. Allowed values: ${FILTER_VOCABULARIES.major.join(', ')}`, 400));
      }
      if (advisingReason && !FILTER_VOCABULARIES.advisingReason.includes(advisingReason)) {
        return next(new AppError(`Invalid advising reason. Allowed values: ${FILTER_VOCABULARIES.advisingReason.join(', ')}`, 400));
      }
      if (scheduleStatus && !FILTER_VOCABULARIES.scheduleStatus.includes(scheduleStatus)) {
        return next(new AppError(`Invalid schedule status. Allowed values: ${FILTER_VOCABULARIES.scheduleStatus.join(', ')}`, 400));
      }
      if (pendingRequestType && !FILTER_VOCABULARIES.pendingRequestType.includes(pendingRequestType)) {
        return next(new AppError(`Invalid pending request type. Allowed values: ${FILTER_VOCABULARIES.pendingRequestType.join(', ')}`, 400));
      }

      const skip = (page - 1) * limit;

      // Build match stage for StudentProfile fields
      const match = {};
      if (major) match.major = major;
      if (advisingReason) match.advisingReason = advisingReason;
      if (scheduleStatus) match.workflowStatus = scheduleStatus; // scheduleStatus maps to workflowStatus
      if (pendingRequestType) match.pendingRequestTypes = { $all: [pendingRequestType] };

      if (advisorId) {
        if (advisorId === 'me') {
          match.advisor = req.user.id;
        } else {
          if (!mongoose.Types.ObjectId.isValid(advisorId)) {
            return next(new AppError('Invalid Advisor ID format', 400));
          }
          match.advisor = new mongoose.Types.ObjectId(advisorId);
        }
      }

      const pipeline = [
        { $match: match },
        {
          $lookup: {
            from: 'users',
            localField: 'user',
            foreignField: '_id',
            as: 'studentUser'
          }
        },
        { $unwind: '$studentUser' }
      ];

      // Search logic (Req 51): Case-insensitive partial match across studentId, fullName and email
      if (q) {
        // Escape regex special characters
        const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        pipeline.push({
          $match: {
            $or: [
              { studentId: { $regex: escapedQ, $options: 'i' } },
              { 'studentUser.fullName': { $regex: escapedQ, $options: 'i' } },
              { 'studentUser.email': { $regex: escapedQ, $options: 'i' } }
            ]
          }
        });
      }

      // Join advisor details
      pipeline.push(
        {
          $lookup: {
            from: 'users',
            localField: 'advisor',
            foreignField: '_id',
            as: 'advisorDetails'
          }
        },
        { $unwind: { path: '$advisorDetails', preserveNullAndEmptyArrays: true } },
        {
          $sort: {
            'studentUser.fullName': 1,
            'studentId': 1
          }
        },
        { $skip: skip },
        { $limit: limit },
        {
          $project: {
            studentId: 1,
            fullName: '$studentUser.fullName',
            email: '$studentUser.email',
            major: 1,
            currentSemester: 1,
            advisor: {
              id: '$advisorDetails._id',
              fullName: '$advisorDetails.fullName',
              email: '$advisorDetails.email'
            },
            workflowStatus: 1,
            blockingStep: 1,
            lastUpdatedAt: '$workflowUpdatedAt'
          }
        }
      );

      const results = await StudentProfile.aggregate(pipeline);

      // Calculate total for pagination based on the same filters
      // We need to simulate the pipeline's match and search for the count
      const countPipeline = [
        { $match: match },
        {
          $lookup: {
            from: 'users',
            localField: 'user',
            foreignField: '_id',
            as: 'studentUser'
          }
        },
        { $unwind: '$studentUser' }
      ];

      if (q) {
        const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        countPipeline.push({
          $match: {
            $or: [
              { studentId: { $regex: escapedQ, $options: 'i' } },
              { 'studentUser.fullName': { $regex: escapedQ, $options: 'i' } },
              { 'studentUser.email': { $regex: escapedQ, $options: 'i' } }
            ]
          }
        });
      }

      countPipeline.push({ $count: 'total' });
      const countResult = await StudentProfile.aggregate(countPipeline);
      const total = countResult.length > 0 ? countResult[0].total : 0;
      const totalPages = Math.ceil(total / limit);

      res.status(200).json({
        success: true,
        message: 'Advising students retrieved successfully',
        data: {
          students: results,
          pagination: {
            page,
            limit,
            total,
            totalPages
          }
        }
      });
    } catch (error) {
      next(error);
    }
  },

  async getFilterOptions(req, res, next) {
    try {
      // To get the current advisor for the 'me' flag, we can use req.user
      const advisors = await mongoose.model('User').find({ role: 'advisor' })
        .select('fullName')
        .lean();

      const advisorOptions = advisors.map(a => ({
        id: a._id,
        name: a.fullName,
        isMe: a._id.toString() === req.user.id
      }));

      res.status(200).json({
        success: true,
        data: {
          advisors: advisorOptions,
          majors: FILTER_VOCABULARIES.major,
          advisingReasons: FILTER_VOCABULARIES.advisingReason,
          scheduleStatuses: FILTER_VOCABULARIES.scheduleStatus,
          pendingRequestTypes: FILTER_VOCABULARIES.pendingRequestType
        }
      });
    } catch (error) {
      next(error);
    }
  },

  async getStudentDetails(req, res, next) {
    try {
      const { studentId } = req.params;

      // Validate studentId format (^\d{2}-\d{4,5}$)
      if (!/^\d{2}-\d{4,5}$/.test(studentId)) {
        return next(new AppError('Invalid student ID format', 400));
      }

      const profile = await StudentProfile.findOne({ studentId }).lean();
      if (!profile) {
        return next(new AppError('Student not found', 404));
      }

      const user = await mongoose.model('User').findById(profile.user).lean();
      if (!user) {
        return next(new AppError('Student user account not found', 404));
      }

      const advisor = await mongoose.model('User').findById(profile.advisor).lean();

      res.status(200).json({
        success: true,
        data: {
          studentId: profile.studentId,
          fullName: user.fullName,
          email: user.email,
          major: profile.major,
          faculty: profile.faculty,
          currentSemester: profile.currentSemester,
          gpa: profile.gpa,
          academicStanding: profile.academicStanding,
          enrollmentStatus: user.accountStatus, // mapping as enrollment status
          advisor: advisor ? {
            id: advisor._id,
            fullName: advisor.fullName,
            email: advisor.email
          } : null,
          advisingReason: profile.advisingReason,
          scheduleStatus: profile.workflowStatus, // mapping as schedule status
          workflowStatus: profile.workflowStatus,
          blockingStep: profile.blockingStep,
          lastUpdatedAt: profile.workflowUpdatedAt,
          pendingRequestTypes: profile.pendingRequestTypes || []
        }
      });
    } catch (error) {
      next(error);
    }
  }
};
