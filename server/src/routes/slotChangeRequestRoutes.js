import { Router } from 'express';
import {
  createSlotChangeRequest,
} from '../services/slotChangeRequestService.js';
import { errorResponse, success } from '../utils/apiResponse.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

const viewerId = (req) => req.user?.id || req.user?._id;

const handle = (res, action, okMessage, fallbackMessage) =>
  action
    .then((data) => success(res, data, okMessage))
    .catch((error) => {
      if (res.headersSent) return undefined;
      const status = error.statusCode || 500;
      return errorResponse(res, error.message || fallbackMessage, status, error.data);
    });

router.use(requireAuth);

// Req 40 create (advising students only).
router.post('/me', allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
  handle(res, createSlotChangeRequest(viewerId(req), req.body), 'Slot-change request submitted.', 'Failed to submit the slot-change request.'),
);

export default router;
