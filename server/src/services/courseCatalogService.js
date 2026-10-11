import mongoose from 'mongoose';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { AppError } from '../utils/AppError.js';
import { toCodeKey } from './courseImportService.js';

function validateId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid Course ID format.', 400);
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(value);
}

// Prerequisites may be stored as course codes or course ids; both resolve to course documents.
export async function hydratePrerequisites(courses) {
  const references = [...new Set(courses.flatMap((course) => course.prerequisites || []).map(String))];
  if (references.length === 0) return courses.map((course) => ({ ...course, prerequisites: [] }));

  const ids = references.filter(isObjectId);
  const codeKeys = references.filter((reference) => !isObjectId(reference)).map(toCodeKey);
  const clauses = [];
  if (ids.length) clauses.push({ _id: { $in: ids } });
  if (codeKeys.length) clauses.push({ codeKey: { $in: codeKeys } });

  const prerequisiteCourses = await Course.find({ $or: clauses }).lean();
  const byId = new Map(prerequisiteCourses.map((course) => [String(course._id), course]));
  const byCode = new Map(prerequisiteCourses.map((course) => [course.codeKey || toCodeKey(course.code), course]));

  return courses.map((course) => ({
    ...course,
    prerequisites: (course.prerequisites || [])
      .map((reference) => String(reference))
      .map((reference) => isObjectId(reference)
        ? byId.get(reference)
        : byCode.get(toCodeKey(reference)))
      .filter(Boolean),
  }));
}

async function resolvePrerequisites(values, currentCourseId, courseCodeKey) {
  if (values === undefined) return undefined;
  if (!Array.isArray(values)) throw new AppError('Prerequisites must be a list.', 400);

  const references = [...new Set(values.map((value) => String(value).trim()).filter(Boolean))];
  const ids = references.filter(isObjectId);
  const codeKeys = references.filter((reference) => !isObjectId(reference)).map(toCodeKey);
  const clauses = [];
  if (ids.length) clauses.push({ _id: { $in: ids } });
  if (codeKeys.length) clauses.push({ codeKey: { $in: codeKeys } });

  const prerequisites = clauses.length ? await Course.find({ $or: clauses }).lean() : [];
  const byId = new Map(prerequisites.map((course) => [String(course._id), course]));
  const byCode = new Map(prerequisites.map((course) => [course.codeKey || toCodeKey(course.code), course]));

  return references.map((reference) => {
    const prerequisite = isObjectId(reference) ? byId.get(reference) : byCode.get(toCodeKey(reference));
    if (!prerequisite) throw new AppError(`Prerequisite course "${reference}" was not found.`, 400);
    if (
      String(prerequisite._id) === String(currentCourseId || '')
      || (prerequisite.codeKey || toCodeKey(prerequisite.code)) === courseCodeKey
    ) {
      throw new AppError('A course cannot be its own prerequisite.', 400);
    }
    return prerequisite.code;
  });
}

async function normalizeCourseInput(data, currentCourseId) {
  const code = String(data.code || '').trim().replace(/\s+/g, ' ');
  const name = String(data.name || '').trim();
  if (!code || !name) throw new AppError('Course code and name are required.', 400);
  if (name.length > 120) throw new AppError('Course name cannot exceed 120 characters.', 400);

  const codeKey = toCodeKey(code);
  const duplicate = await Course.findOne({ codeKey, ...(currentCourseId ? { _id: { $ne: currentCourseId } } : {}) });
  if (duplicate) throw new AppError('A course with this code already exists.', 409);

  const values = {
    code,
    codeKey,
    name,
    creditHours: data.creditHours,
    lectureHours: data.lectureHours,
    tutorialHours: data.tutorialHours,
    labHours: data.labHours,
    courseType: data.courseType,
    faculty: data.faculty,
    major: data.major || 'All',
    recommendedSemester: data.recommendedSemester ?? null,
    offeringSeasons: data.offeringSeasons || (data.offeringSeason ? [data.offeringSeason] : []),
    description: data.description || '',
  };

  if (values.offeringSeasons.length === 0) {
    throw new AppError('At least one offering season is required.', 400);
  }
  values.offeringSeason = values.offeringSeasons[0];
  values.prerequisites = await resolvePrerequisites(data.prerequisites, currentCourseId, codeKey);
  if (values.prerequisites === undefined) delete values.prerequisites;

  return values;
}

function handleValidationError(error) {
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    throw new AppError(error.message, 400);
  }
  if (error.code === 11000) {
    throw new AppError('A course with this code already exists.', 409);
  }
  throw error;
}

export const courseCatalogService = {
  async getCourses(query = {}) {
    const filter = {};
    const search = String(query.search || '').trim();
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ code: expression }, { name: expression }, { description: expression }];
    }
    if (query.courseType && query.courseType !== 'all') filter.courseType = query.courseType;
    if (query.major && query.major !== 'all') {
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ major: query.major }, { major: 'All' }, { major: { $exists: false } }] },
      ];
    }
    if (query.semester && query.semester !== 'all') {
      const semester = Number(query.semester);
      if (!Number.isInteger(semester) || semester < 1 || semester > 10) {
        throw new AppError('Semester filter must be a number between 1 and 10.', 400);
      }
      filter.recommendedSemester = semester;
    }
    if (query.season && query.season !== 'all') {
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ offeringSeasons: query.season }, { offeringSeason: query.season }] },
      ];
    }

    const courses = await Course.find(filter).sort({ code: 1 }).lean();
    return hydratePrerequisites(courses);
  },

  async getCourseById(id) {
    validateId(id);
    const course = await Course.findById(id).lean();
    if (!course) throw new AppError('Course not found.', 404);

    const [hydratedCourse, allCourses] = await Promise.all([
      hydratePrerequisites([course]),
      Course.find().lean(),
    ]);
    const codeKey = course.codeKey || toCodeKey(course.code);
    const dependentCourses = allCourses.filter((candidate) =>
      (candidate.prerequisites || []).some((prerequisite) => toCodeKey(prerequisite) === codeKey)
    );

    return { ...hydratedCourse[0], dependentCourses };
  },

  async createCourse(data) {
    const values = await normalizeCourseInput(data);
    try {
      const course = await Course.create(values);
      return this.getCourseById(course._id);
    } catch (error) {
      handleValidationError(error);
    }
  },

  async updateCourse(id, data) {
    validateId(id);
    const current = await Course.findById(id);
    if (!current) throw new AppError('Course not found.', 404);
    const values = await normalizeCourseInput(data, id);
    const previousCodeKey = current.codeKey || toCodeKey(current.code);
    try {
      await Course.updateOne({ _id: id }, { $set: values }, { runValidators: true });

      // Prerequisites are stored by code, so a renamed course must be renamed in its dependents too.
      if (values.codeKey !== previousCodeKey) {
        const dependents = await Course.find({ _id: { $ne: id } }, 'prerequisites').lean();
        for (const dependent of dependents) {
          const prerequisites = (dependent.prerequisites || []).map((reference) =>
            !isObjectId(reference) && toCodeKey(reference) === previousCodeKey ? values.code : reference
          );
          if (prerequisites.some((reference, index) => reference !== dependent.prerequisites[index])) {
            await Course.updateOne({ _id: dependent._id }, { $set: { prerequisites } });
          }
        }
      }
      return this.getCourseById(id);
    } catch (error) {
      handleValidationError(error);
    }
  },

  async deleteCourse(id) {
    validateId(id);
    const course = await Course.findById(id).lean();
    if (!course) throw new AppError('Course not found.', 404);

    const allCourses = await Course.find({ _id: { $ne: id } }, 'code codeKey prerequisites').lean();
    if (allCourses.some((candidate) =>
      (candidate.prerequisites || []).some((prerequisite) => toCodeKey(prerequisite) === (course.codeKey || toCodeKey(course.code)))
    )) {
      throw new AppError('Course cannot be deleted because other courses list it as a prerequisite.', 409);
    }
    if (await CourseOffering.exists({ course: id })) {
      throw new AppError('Course cannot be deleted while course offerings exist.', 409);
    }

    await Course.deleteOne({ _id: id });
    return { id };
  },
};
