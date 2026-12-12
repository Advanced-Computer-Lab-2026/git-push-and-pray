import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { chatRateLimit } from '../middleware/chatRateLimit.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { chooseOption, interpretCommand } from '../services/chat/assistantInterpreter.js';
import { answerRiskQuestion } from '../services/riskAssistantService.js';
import { answerAnalyticsQuestion } from '../services/analyticsAssistantService.js';
import { success } from '../utils/apiResponse.js';

// "Do it for me" assistant (every signed-in role). The server only interprets the command;
// the browser asks for confirmation and performs it through the normal API as the user.
const router = Router();

router.use(authenticate, allowRoles(...Object.values(ROLES)));

router.post('/interpret', chatRateLimit, async (req, res, next) => {
  try {
    const { message, actions = [], pages = [], wait = true } = req.body || {};
    return success(res, await interpretCommand({ message, actions, pages, wait: wait !== false }));
  } catch (error) {
    return next(error);
  }
});

// Maps an answer the browser could not match to one of the choices it offered.
router.post('/choose', chatRateLimit, async (req, res, next) => {
  try {
    const { message, question = '', choices } = req.body || {};
    return success(res, await chooseOption({ message, question, choices }));
  } catch (error) {
    return next(error);
  }
});

router.post('/analytics', chatRateLimit, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR), async (req, res, next) => {
  try {
    const { question, filters } = req.body || {};
    return success(res, await answerAnalyticsQuestion(question, filters));
  } catch (error) {
    return next(error);
  }
});

router.post('/risk', allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR, ROLES.ADVISOR), chatRateLimit, async (req, res, next) => {
  try {
    const { question, filters } = req.body || {};
    return success(res, await answerRiskQuestion(question, filters, String(req.user.id || req.user._id)));
  } catch (error) {
    return next(error);
  }
});

export default router;
