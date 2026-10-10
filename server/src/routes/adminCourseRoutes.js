import { Router } from 'express';
import multer from 'multer';
import { ROLES } from '../constants/roles.js';
import { MAX_IMPORT_FILE_BYTES } from '../constants/courseImport.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { AppError } from '../utils/AppError.js';
import { validateCourseImport, importCourses } from '../controllers/courseImportController.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_FILE_BYTES },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    if (!name.endsWith('.csv')) {
      return cb(new AppError('Only .csv files are accepted.', 400));
    }
    return cb(null, true);
  },
});

function handleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError('File exceeds the 2 MB limit.', 400));
    }
    return next(err instanceof AppError ? err : new AppError(err.message, 400));
  });
}

router.post(
  '/courses/import/validate',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  handleUpload,
  validateCourseImport
);

router.post(
  '/courses/import',
  requireAuth,
  allowRoles(ROLES.ADMINISTRATOR),
  handleUpload,
  importCourses
);

export default router;
