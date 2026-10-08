import { errorResponse, success } from '../utils/apiResponse.js';
import { getStudentByIdentifier, listStudentsDirectory } from '../services/studentDirectoryService.js';
import { serializeStudentEntry } from '../services/studentDirectoryService.js';
import { ROLES } from '../constants/roles.js';

export async function getStudents(req, res) {
  try {
    const query = {
      search: req.query.search,
      studentType: req.query.studentType,
      assignedAdvisor: req.query.assignedAdvisor,
      major: req.query.major,
      currentSemester: req.query.currentSemester,
      academicStanding: req.query.academicStanding,
      workflowStatus: req.query.workflowStatus,
      blockingStep: req.query.blockingStep,
      accountStatus: req.query.accountStatus,
    };

    const students = await listStudentsDirectory(query);
    return success(res, { items: students, total: students.length }, 'Student directory retrieved successfully.');
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to retrieve student directory.', 500);
  }
}

export async function getStudentById(req, res) {
  try {
    const { id } = req.params;
    if (!id) {
      return errorResponse(res, 'Student identifier is required.', 400);
    }

    const student = await getStudentByIdentifier(id);
    if (!student) {
      return errorResponse(res, 'Student not found.', 404);
    }

    return success(res, serializeStudentEntry(student), 'Student details retrieved successfully.');
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to retrieve student details.', 500);
  }
}

export function requireCoordinatorOrAdministrator(req, res, next) {
  if (!req.user || ![ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(req.user.role)) {
    return errorResponse(res, 'Access denied. Coordinator or Administrator privileges required.', 403);
  }
  return next();
}
