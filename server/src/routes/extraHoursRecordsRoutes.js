import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { AppError } from '../utils/AppError.js';
import {
  buildRecords,
  getRecordDetails,
} from '../services/extraHoursRecordService.js';

const router = Router();

const coordinatorOrAdministrator = (req, res, next) => {
  if (![ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(req.user?.role)) {
    return next(
      new AppError('Only coordinators and administrators can view these records.', 403),
    );
  }
  return next();
};

router.get('/', requireAuth, coordinatorOrAdministrator, async (req, res, next) => {
  try {
    const records = await buildRecords(
      typeof req.query.q === 'string' ? req.query.q : '',
      {
        from: req.query.from,
        to: req.query.to,
        settlementOption: req.query.settlementOption,
        status: req.query.status,
      },
    );
    return res.json(records);
  } catch (error) {
    return next(error);
  }
});

router.get('/:requestId', requireAuth, coordinatorOrAdministrator, async (req, res, next) => {
  try {
    const details = await getRecordDetails(req.params.requestId);
    return res.json(details);
  } catch (error) {
    return next(error);
  }
});

export default router;
