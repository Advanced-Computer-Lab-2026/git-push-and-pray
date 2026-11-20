import { success } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import {
  assignSlot,
  changeSlot,
  getCourseSlots,
  getDraftSchedule,
  removeSlot,
} from '../services/slotAssignmentService.js';

const run = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(error);
  }
};

const requireBodyId = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) throw new AppError(`${label} is required.`, 400);
  return value.trim();
};

export const getDraft = run(async (req, res) => {
  success(res, await getDraftSchedule(req.params.studentId, req.query.termId), 'Draft schedule retrieved.');
});

export const getSlots = run(async (req, res) => {
  success(res, await getCourseSlots(req.params.studentId, req.params.offeringId, req.query.termId), 'Course slots retrieved.');
});

export const assign = run(async (req, res) => {
  const slotId = requireBodyId(req.body?.slotId, 'slotId');
  const data = await assignSlot(req.params.studentId, req.params.offeringId, slotId, req.query.termId);
  success(res, data, 'Slot assigned.', 201);
});

export const change = run(async (req, res) => {
  const newSlotId = requireBodyId(req.body?.newSlotId, 'newSlotId');
  const data = await changeSlot(req.params.studentId, req.params.offeringId, req.params.slotId, newSlotId, req.query.termId);
  success(res, data, 'Slot changed.');
});

export const remove = run(async (req, res) => {
  const data = await removeSlot(req.params.studentId, req.params.offeringId, req.params.slotId, req.query.termId);
  success(res, data, 'Slot removed.');
});
