import { success } from '../utils/apiResponse.js';
import {
  deleteChatSession,
  getChatSession,
  getChatStatus,
  handleChatMessage,
} from '../services/chat/chatService.js';

const userIdOf = (req) => String(req.user?._id ?? req.user?.id);

export async function postMessage(req, res, next) {
  try {
    const data = await handleChatMessage({
      userId: userIdOf(req),
      message: req.body?.message,
      sessionId: req.body?.sessionId ?? null,
    });
    return success(res, data, 'Reply generated.');
  } catch (error) {
    return next(error);
  }
}

export async function getStatus(req, res, next) {
  try {
    return success(res, await getChatStatus(), 'Chat assistant status.');
  } catch (error) {
    return next(error);
  }
}

export async function getSession(req, res, next) {
  try {
    return success(res, await getChatSession({ userId: userIdOf(req), sessionId: req.params.sessionId }), 'Chat session.');
  } catch (error) {
    return next(error);
  }
}

export async function deleteSession(req, res, next) {
  try {
    return success(res, await deleteChatSession({ userId: userIdOf(req), sessionId: req.params.sessionId }), 'Chat session deleted.');
  } catch (error) {
    return next(error);
  }
}
