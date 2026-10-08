import * as templateService from '../services/scheduleTemplateService.js';
import { success } from '../utils/apiResponse.js';

export async function createTemplate(req, res) {
  const template = await templateService.createTemplate(req.body, req.user?._id);
  // If we reach this line, the service did NOT throw → the template was saved
  success(res, template, 'Schedule template created.', 201);
}

export async function getTemplateOptions(req, res) {
  success(res, await templateService.getTemplateOptions(req.query.term));
}