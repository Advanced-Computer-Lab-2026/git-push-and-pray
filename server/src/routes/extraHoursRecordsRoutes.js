import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { buildRecords } from '../services/extraHoursRecordService.js';

const router = Router();

const coordinatorOrAdministrator = (req, res, next) => {
  if (![ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(req.user?.role)) {
    return res
      .status(403)
      .json({ message: 'Only coordinators and administrators can view these records.' });
  }
  return next();
};

router.get('/', requireAuth, coordinatorOrAdministrator, async (req, res, next) => {
  try {
    const records = await buildRecords();
    return res.json(records);
  } catch (error) {
    return next(error);
  }
});

export default router;
