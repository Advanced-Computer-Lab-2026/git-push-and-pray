import Course from '../models/Course.js';
import { success, errorResponse } from '../utils/apiResponse.js';

// Req 18.0: Create a course in the course catalogue
export async function createCourse(req, res) {
  try {
    const {
      code,
      name,
      creditHours,
      lectureHours,
      tutorialHours,
      labHours,
      courseType,
      faculty,
      major,
      recommendedSemester,
      offeringSeasons,
      prerequisites,
      description,
    } = req.body;

    if (!code || !name) {
      return errorResponse(res, 'Course code and name are required.', 400);
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await Course.findOne({ code: cleanCode });
    if (existing) {
      return errorResponse(res, `Course with code "${cleanCode}" already exists.`, 409);
    }

    // Validate prerequisite IDs if provided
    if (prerequisites && Array.isArray(prerequisites) && prerequisites.length > 0) {
      const validCount = await Course.countDocuments({ _id: { $in: prerequisites } });
      if (validCount !== prerequisites.length) {
        return errorResponse(res, 'One or more prerequisite courses were not found in the catalogue.', 400);
      }
    }

    const newCourse = await Course.create({
      code: cleanCode,
      name: name.trim(),
      creditHours: creditHours !== undefined ? Number(creditHours) : 4,
      lectureHours: lectureHours !== undefined ? Number(lectureHours) : 2,
      tutorialHours: tutorialHours !== undefined ? Number(tutorialHours) : 2,
      labHours: labHours !== undefined ? Number(labHours) : 0,
      courseType: courseType || 'core',
      faculty: faculty || 'MET',
      major: major || 'All',
      recommendedSemester: recommendedSemester ? Number(recommendedSemester) : 1,
      offeringSeasons: offeringSeasons && offeringSeasons.length ? offeringSeasons : ['Winter', 'Spring'],
      prerequisites: prerequisites || [],
      description: description || '',
    });

    const populatedCourse = await Course.findById(newCourse._id).populate('prerequisites', 'code name creditHours courseType');

    return success(res, populatedCourse, 'Course created successfully in course catalogue.', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to create course.', 500);
  }
}

// Req 19.0: View course catalogue and filter/search
export async function getCourses(req, res) {
  try {
    const { search, courseType, faculty, major, semester, season } = req.query;
    const filter = {};

    if (search) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ code: regex }, { name: regex }, { description: regex }];
    }

    if (courseType && courseType !== 'all') {
      filter.courseType = new RegExp(`^${courseType}$`, 'i');
    }

    if (faculty && faculty !== 'all') {
      filter.faculty = faculty;
    }

    if (major && major !== 'all') {
      filter.major = { $in: [major, 'All', 'all'] };
    }

    if (semester && semester !== 'all') {
      filter.recommendedSemester = Number(semester);
    }

    if (season && season !== 'all') {
      filter.offeringSeasons = { $in: [season] };
    }

    const courses = await Course.find(filter)
      .populate('prerequisites', 'code name creditHours courseType faculty major')
      .sort({ recommendedSemester: 1, code: 1 });

    return success(res, courses, 'Course catalogue retrieved successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve course catalogue.', 500);
  }
}

// Req 19.0: View single course details by ID or code
export async function getCourseById(req, res) {
  try {
    const { id } = req.params;
    let course;
    if (id.match(/^[0-9a-fA-F]{24}$/)) {
      course = await Course.findById(id).populate('prerequisites', 'code name creditHours courseType faculty major recommendedSemester offeringSeasons');
    } else {
      course = await Course.findOne({ code: id.toUpperCase() }).populate('prerequisites', 'code name creditHours courseType faculty major recommendedSemester offeringSeasons');
    }

    if (!course) {
      return errorResponse(res, 'Course not found in catalogue.', 404);
    }

    // Also find any courses that have this course as a prerequisite
    const dependentCourses = await Course.find({ prerequisites: course._id }).select('code name courseType recommendedSemester');

    return success(res, { ...course.toObject(), dependentCourses }, 'Course details retrieved successfully.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve course details.', 500);
  }
}

// Req 20.0: Update a course in the course catalogue
export async function updateCourse(req, res) {
  try {
    const { id } = req.params;
    const {
      code,
      name,
      creditHours,
      lectureHours,
      tutorialHours,
      labHours,
      courseType,
      faculty,
      major,
      recommendedSemester,
      offeringSeasons,
      prerequisites,
      description,
    } = req.body;

    const course = await Course.findById(id);
    if (!course) {
      return errorResponse(res, 'Course not found.', 404);
    }

    if (code) {
      const cleanCode = code.trim().toUpperCase();
      if (cleanCode !== course.code) {
        const duplicate = await Course.findOne({ _id: { $ne: id }, code: cleanCode });
        if (duplicate) {
          return errorResponse(res, `Another course with code "${cleanCode}" already exists.`, 409);
        }
        course.code = cleanCode;
      }
    }

    if (prerequisites) {
      // Prevent course from listing itself as a prerequisite
      if (prerequisites.some((pId) => String(pId) === String(id))) {
        return errorResponse(res, 'A course cannot have itself as a prerequisite.', 400);
      }
      course.prerequisites = prerequisites;
    }

    if (name !== undefined) course.name = name.trim();
    if (creditHours !== undefined) course.creditHours = Number(creditHours);
    if (lectureHours !== undefined) course.lectureHours = Number(lectureHours);
    if (tutorialHours !== undefined) course.tutorialHours = Number(tutorialHours);
    if (labHours !== undefined) course.labHours = Number(labHours);
    if (courseType !== undefined) course.courseType = courseType;
    if (faculty !== undefined) course.faculty = faculty;
    if (major !== undefined) course.major = major;
    if (recommendedSemester !== undefined) course.recommendedSemester = Number(recommendedSemester);
    if (offeringSeasons !== undefined) course.offeringSeasons = offeringSeasons;
    if (description !== undefined) course.description = description;

    await course.save();

    const populated = await Course.findById(course._id).populate('prerequisites', 'code name creditHours courseType');

    return success(res, populated, 'Course updated successfully in course catalogue.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to update course.', 500);
  }
}

// Req 21.0: Delete a course from the course catalogue
export async function deleteCourse(req, res) {
  try {
    const { id } = req.params;

    const course = await Course.findById(id);
    if (!course) {
      return errorResponse(res, 'Course not found in catalogue.', 404);
    }

    // Check if other courses depend on this as a prerequisite
    const dependents = await Course.find({ prerequisites: id }).select('code name');
    if (dependents.length > 0) {
      const depCodes = dependents.map((d) => d.code).join(', ');
      return errorResponse(
        res,
        `Cannot delete course ${course.code} because it is a prerequisite for: ${depCodes}. Remove the prerequisite association first.`,
        400
      );
    }

    await Course.findByIdAndDelete(id);

    return success(res, { id, code: course.code }, `Course ${course.code} deleted successfully from catalogue.`);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to delete course.', 500);
  }
}
