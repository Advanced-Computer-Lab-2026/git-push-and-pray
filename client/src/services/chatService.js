import { apiClient } from './apiClient';

// Feature 2: "Ask the Advisor" chatbot API.

export async function sendChatMessage(message, sessionId = null) {
  const { data } = await apiClient.post('/chat', { message, sessionId });
  return data.data;
}

export async function getChatStatus() {
  const { data } = await apiClient.get('/chat/status');
  return data.data;
}

export async function getChatSession(sessionId) {
  const { data } = await apiClient.get(`/chat/${encodeURIComponent(sessionId)}`);
  return data.data;
}

export async function deleteChatSession(sessionId) {
  const { data } = await apiClient.delete(`/chat/${encodeURIComponent(sessionId)}`);
  return data.data;
}
