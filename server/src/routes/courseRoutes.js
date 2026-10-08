import { Router } from 'express';
import {
  createCourse,
  getCourses,
  getCourseById,
  updateCourse,
  deleteCourse,
} from '../controllers/courseController.js';

const router = Router();

router.route('/')
  .get(getCourses)    // Req 19.0
  .post(createCourse); // Req 18.0

router.route('/:id')
  .get(getCourseById)  // Req 19.0
  .put(updateCourse)   // Req 20.0
  .delete(deleteCourse); // Req 21.0

export default router;
