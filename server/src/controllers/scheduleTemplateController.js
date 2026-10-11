import * as templateService from '../services/scheduleTemplateService.js';
import { success } from '../utils/apiResponse.js';

export async function createTemplate(req, res) {
  const template = await templateService.createTemplate(req.body, req.user?._id);
  // If we reach this line, the service did NOT throw → the template was saved
  success(res, template, 'Schedule template created.', 201);
}

export async function getTemplateOptions(req, res) {
  success(res, await templateService.getTemplateOptions(req.query.term, { major: req.query.major, semester: req.query.semester }));
}
export async function listTemplates(req, res) {
  success(res, await templateService.listTemplates(req.query));
}

export async function getTemplate(req, res) {
  success(res, await templateService.getTemplate(req.params.id));
}

export async function updateTemplate(req, res) {
  const template = await templateService.updateTemplate(req.params.id, req.body);
  success(res, template, 'Schedule template updated.');
}
export async function listEligibleStudents(req, res) {
  success(res, await templateService.listEligibleStudents(req.params.id));
}

export async function assignStudent(req, res) {
  const schedule = await templateService.assignStudent(req.params.id, req.body.studentProfileId);
  success(res, schedule, 'Student assigned to the group.');
}