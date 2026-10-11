import { Router } from 'express';
import { authenticate } from '../middleware/authMiddleware.js';
import {
  getMails,
  getMailById,
  markMailRead,
  markAllMailsRead,
  getUnreadCount,
} from '../controllers/mailController.js';

const router = Router();

// All mail routes are authenticated; any logged-in user can access their own mailbox
router.use(authenticate);

// Unread count quick endpoint
router.get('/unread-count', getUnreadCount);

// Bulk mark-all-read
router.patch('/mark-all-read', markAllMailsRead);

// List user's mails, newest first
router.get('/', getMails);

// Single mail endpoints
router.get('/:id', getMailById);
router.patch('/:id/read', markMailRead);

export default router;
