import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { chatRateLimit } from '../middleware/chatRateLimit.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { interpretCommand } from '../services/chat/assistantInterpreter.js';
import { success } from '../utils/apiResponse.js';

// "Do it for me" assistant (every signed-in role). The server only interprets the command;
// the browser asks for confirmation and performs it through the normal API as the user.
const router = Router();

router.use(authenticate, allowRoles(...Object.values(ROLES)));

router.post('/interpret', chatRateLimit, async (req, res, next) => {
  try {
    const { message, actions = [], pages = [] } = req.body || {};
    return success(res, await interpretCommand({ message, actions, pages }));
  } catch (error) {
    return next(error);
  }
});

export default router;
