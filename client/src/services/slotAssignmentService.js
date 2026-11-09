import { apiClient } from './apiClient';

// Reqs 75-78: slot management in a student's draft schedule (Advisors and Coordinators).
const base = (studentId, offeringId) =>
  `/slot-management/students/${encodeURIComponent(studentId)}/offerings/${encodeURIComponent(offeringId)}/slots`;

export async function getDraftSchedule(studentId) {
  const { data } = await apiClient.get(`/slot-management/students/${encodeURIComponent(studentId)}/draft`);
  return data;
}

export async function getCourseSlots(studentId, offeringId) {
  const { data } = await apiClient.get(base(studentId, offeringId));
  return data;
}

export async function assignSlot(studentId, offeringId, slotId) {
  const { data } = await apiClient.post(base(studentId, offeringId), { slotId });
  return data;
}

export async function changeSlot(studentId, offeringId, slotId, newSlotId) {
  const { data } = await apiClient.put(`${base(studentId, offeringId)}/${encodeURIComponent(slotId)}`, { newSlotId });
  return data;
}

export async function removeSlot(studentId, offeringId, slotId) {
  const { data } = await apiClient.delete(`${base(studentId, offeringId)}/${encodeURIComponent(slotId)}`);
  return data;
}
