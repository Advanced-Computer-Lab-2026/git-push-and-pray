import { Router } from 'express';
import { authorize, protect } from '../middleware/authMiddleware.js'; // req 1 (teammate)
import { getEligibleSwapGroups } from '../controllers/swapController.js';

const router = Router();

router.use(protect, authorize('Normal Student'));

router.get('/eligible-groups', getEligibleSwapGroups); // req 34
// req 35 (submit a swap request) will add: router.post('/', ...)

export default router;
