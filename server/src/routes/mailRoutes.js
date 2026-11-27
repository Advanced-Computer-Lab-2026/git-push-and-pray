import { Router } from 'express';
import { authenticate } from '../middleware/authMiddleware.js';
import {
  getMails,
  getMailById,
  markMailRead,
  markAllMailsRead,
  getUnreadCount,
  listMailRecipients,
  composeMail,
  triggerProbationWarnings,
} from '../controllers/mailController.js';

const router = Router();

// All mail routes are authenticated; any logged-in user can access their own mailbox
router.use(authenticate);

// Unread count quick endpoint
router.get('/unread-count', getUnreadCount);

// Database user directory for composing/replying to emails
router.get('/recipients', listMailRecipients);

// Req 118 integration: evaluate completed terms for probation warnings
router.post('/probation-warnings/evaluate', triggerProbationWarnings);

// Bulk mark-all-read
router.patch('/mark-all-read', markAllMailsRead);

// List user's mails (inbox + sent), newest first
router.get('/', getMails);

// Compose / send a new email or reply to another user in the database
router.post('/', composeMail);

// Single mail endpoints
router.get('/:id', getMailById);
router.patch('/:id/read', markMailRead);

export default router;
