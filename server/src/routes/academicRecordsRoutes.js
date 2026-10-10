import { Router } from 'express';
import { getAcademicHistory } from '../controllers/academicRecordsController.js';

const router = Router();


router.get('/students/:studentId/academic-history', getAcademicHistory);

export default router;