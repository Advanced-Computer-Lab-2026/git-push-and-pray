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

// Bulk mark-all-read endpoints (supported via PATCH, PUT, and POST)
router.patch('/mark-all-read', markAllMailsRead);
router.put('/mark-all-read', markAllMailsRead);
router.post('/mark-all-read', markAllMailsRead);

// List user's mails, newest first
router.get('/', getMails);

// Single mail endpoints
router.get('/:id', getMailById);
router.patch('/:id/read', markMailRead);
router.put('/:id/read', markMailRead);
router.post('/:id/read', markMailRead);
router.patch('/:id', markMailRead);

export default router;
