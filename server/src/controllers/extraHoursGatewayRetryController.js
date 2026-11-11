import {
  listGatewayPaymentsForRequest,
  recordFailedOrCancelledGatewayAttempt,
  retryGatewayPayment,
} from '../services/extraHoursGatewayRetryService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 93: GET /api/extra-hours-requests/approved/:id/gateway-payments
export async function listGatewayPayments(req, res, next) {
  try {
    const payments = await listGatewayPaymentsForRequest(currentUserId(req), req.params.id);
    return success(res, { payments }, 'Gateway payment attempts retrieved');
  } catch (error) {
    return next(error);
  }
}

// Req 93: POST /api/extra-hours-requests/approved/:id/gateway-payments/attempt
export async function recordGatewayAttempt(req, res, next) {
  try {
    const result = await recordFailedOrCancelledGatewayAttempt(
      currentUserId(req),
      req.params.id,
      req.body,
    );
    return success(res, result, `Gateway payment marked as ${result.attempt.status}`);
  } catch (error) {
    return next(error);
  }
}

// Req 93: POST /api/extra-hours-requests/approved/:id/gateway-payments/retry
export async function retryGatewayPaymentAttempt(req, res, next) {
  try {
    const result = await retryGatewayPayment(currentUserId(req), req.params.id, req.body);
    return success(res, result, 'Gateway payment retry succeeded and extra hours activated');
  } catch (error) {
    return next(error);
  }
}
