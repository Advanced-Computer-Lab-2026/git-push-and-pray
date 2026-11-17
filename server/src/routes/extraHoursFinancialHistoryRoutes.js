import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  exportFinancialRecords,
  listFinancialRecords,
} from '../controllers/coordinatorExtraHoursFinancialRecordsController.js';
import { listMyExtraHoursFinancialHistory } from '../controllers/extraHoursFinancialHistoryController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 127: Coordinators and Administrators view payment and deferred-charge records.
router.get(
  '/financial-records',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  listFinancialRecords,
);

// Req 127: Coordinators and Administrators export extra-hours financial records matching Req 99 search.
router.get(
  '/financial-records/export',
  requireAuth,
  allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR),
  exportFinancialRecords,
);

// Req 97: Advising Student views their extra-hours payment and deferred-charge history including each record's settlement option and status.
router.get(
  '/financial-history',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  listMyExtraHoursFinancialHistory,
);

export default router;
