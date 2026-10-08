import { Router } from 'express';
import {
  createTerm,
  getTerms,
  getTermById,
  updateTerm,
  deleteTerm,
} from '../controllers/termController.js';

const router = Router();

router.route('/')
  .get(getTerms)
  .post(createTerm); // Req 16.0

router.route('/:id')
  .get(getTermById)
  .put(updateTerm)   // Req 17.0
  .delete(deleteTerm);

export default router;
