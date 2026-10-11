import * as weeklyScheduleService from '../services/weeklyScheduleService.js';
import { success } from '../utils/apiResponse.js';

export async function getMyWeeklySchedule(req, res) {
  success(res, await weeklyScheduleService.getMyWeeklySchedule(req.user));
}

export async function getMyRegisteredCourses(req, res) {
  success(res, await weeklyScheduleService.getMyRegisteredCourses(req.user));
}

export async function getStudentWeeklySchedule(req, res) {
  success(res, await weeklyScheduleService.getStudentWeeklySchedule(req.user, req.params.id));
}

export async function searchStudents(req, res) {
  success(res, await weeklyScheduleService.searchStudents(req.user, req.query.search));
}
