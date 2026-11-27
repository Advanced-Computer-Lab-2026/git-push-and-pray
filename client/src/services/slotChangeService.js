import { apiClient } from './apiClient';
import { getSlotChangeRequests } from './slotChangeRequestService';

// Requirements 40-43: advising-student slot-change requests.

// Req 40: request a change to one assigned lecture/tutorial/lab slot.
export async function createSlotChangeRequest(payload) {
  const { data } = await apiClient.post('/slot-change-requests/me', payload);
  return data;
}

// Req 41: my requests, statuses and the Advisor/Coordinator response.
export async function listMySlotChangeRequests() {
  const { data } = await apiClient.get('/slot-change-requests/me');
  return data;
}

// Req 42: withdraw my pending request.
export async function withdrawSlotChangeRequest(requestId) {
  const { data } = await apiClient.post(
    `/slot-change-requests/me/${encodeURIComponent(requestId)}/withdraw`,
  );
  return data;
}

// Req 43: Advisor / Coordinator listing of advising-student requests.
const toStaffRow = (request) => ({
  ...request,
  student: {
    fullName: request.fullName ?? null,
    studentId: request.studentId ?? null,
    advisorName: request.advisorName ?? null,
  },
  submittedAt: request.createdAt ?? null,
  preferenceNote: request.studentNote ?? null,
  response: request.respondedAt
    ? {
        note: request.responseNote ?? null,
        approvedSlot: request.replacementSlot ?? null,
        respondedBy: null,
        respondedAt: request.respondedAt,
      }
    : null,
});

export async function listStaffSlotChangeRequests(filters = {}) {
  const body = await getSlotChangeRequests(filters);
  const requests = Array.isArray(body?.data?.requests) ? body.data.requests.map(toStaffRow) : [];
  return { ...body, data: { ...body?.data, requests } };
}
