import { placeholder } from '../services/placeholderService.js';
import { success } from '../utils/apiResponse.js';

export const createPlaceholderController = (resource) => ({
  list: (req, res) => success(res, placeholder(resource), `${resource} list endpoint placeholder`),
  getById: (req, res) => success(res, { ...placeholder(resource), id: req.params.id }, `${resource} detail endpoint placeholder`),
  create: (req, res) => res.status(501).json({ success: false, message: `${resource} create is not implemented yet.` }),
  update: (req, res) => res.status(501).json({ success: false, message: `${resource} update is not implemented yet.` }),
  remove: (req, res) => res.status(501).json({ success: false, message: `${resource} delete is not implemented yet.` }),
});
