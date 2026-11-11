import {
  getSettlementDocumentForStudent,
  streamSettlementDocumentPdf,
} from '../services/extraHoursReceiptConfirmationService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 94: GET /api/extra-hours-requests/approved/:id/settlement-document
export async function viewSettlementDocument(req, res, next) {
  try {
    const document = await getSettlementDocumentForStudent(currentUserId(req), req.params.id);
    return success(res, { document }, `${document.documentTitle} retrieved`);
  } catch (error) {
    return next(error);
  }
}

// Req 94: GET /api/extra-hours-requests/approved/:id/settlement-document/pdf
export async function downloadSettlementDocumentPdf(req, res, next) {
  try {
    const document = await getSettlementDocumentForStudent(currentUserId(req), req.params.id);
    streamSettlementDocumentPdf(document, res);
  } catch (error) {
    return next(error);
  }
}
