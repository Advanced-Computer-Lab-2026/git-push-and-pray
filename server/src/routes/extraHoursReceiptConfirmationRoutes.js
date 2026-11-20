import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  downloadSettlementDocumentPdf,
  viewSettlementDocument,
} from '../controllers/extraHoursReceiptConfirmationController.js';
import { authenticate as requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();

// Req 94: Advising Student views and downloads a payment receipt or deferred-payment confirmation.
router.get(
  '/approved/:id/settlement-document',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  viewSettlementDocument,
);
router.get(
  '/approved/:id/settlement-document/pdf',
  requireAuth,
  allowRoles(ROLES.ADVISING_STUDENT),
  downloadSettlementDocumentPdf,
);

export default router;
