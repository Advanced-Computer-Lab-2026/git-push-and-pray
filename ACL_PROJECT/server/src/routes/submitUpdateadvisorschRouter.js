import { Router } from 'express';
import { update, submit } from '../controllers/submitUpdateAdvisorScheduleController.js';

const router = Router();

router.put('/:scheduleId', update);
router.post('/:scheduleId/submit', submit);

export default router;
