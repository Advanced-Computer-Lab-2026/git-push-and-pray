import { Router } from 'express';
import {
  getNotifications,
  markAllNotificationsRead,
  setNotificationReadStatus,
} from '../controllers/notificationController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = Router();

// Every notification endpoint is private: authenticate runs first and sets req.user.
router.use(authenticate);

// Requirement 5: list my notifications (+ unread count for the header badge)
router.get('/', getNotifications);

// Bulk action. Declared before '/:id/read' for readability; the paths cannot clash
// because '/:id/read' needs two segments while this one has only one.
router.patch('/mark-all-read', markAllNotificationsRead);

// Mark ONE notification as read / unread
router.patch('/:id/read', setNotificationReadStatus);

export default router;