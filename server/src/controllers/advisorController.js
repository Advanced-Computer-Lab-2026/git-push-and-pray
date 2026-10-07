import { AppError } from '../utils/AppError.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';

export const advisorController = {
  async getAdvisingStudents(req, res, next) {
    try {
      let { page = 1, limit = 20 } = req.query;
      page = Math.max(1, parseInt(page));
      limit = Math.min(100, Math.max(1, parseInt(limit)));

      const skip = (page - 1) * limit;

      // Using aggregation to sort by User's fullName
      const results = await StudentProfile.aggregate([
        {
          $lookup: {
            from: 'users',
            localField: 'user',
            foreignField: '_id',
            as: 'studentUser'
          }
        },
        { $unwind: '$studentUser' },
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
      });

      const total = await StudentProfile.countDocuments();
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
  }
};
