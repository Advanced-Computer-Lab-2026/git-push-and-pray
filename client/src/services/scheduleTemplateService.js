import { apiClient } from './apiClient';

export const getTemplateOptions = (term, { major, semester } = {}) =>
  apiClient
    .get('/schedule-templates/options', { params: { ...(term ? { term } : {}), ...(major ? { major } : {}), ...(semester ? { semester } : {}) } })
    .then((res) => res.data.data);
export const createTemplate = (body) => apiClient.post('/schedule-templates', body).then((res) => res.data.data);
export const listTemplates = (filters = {}) => apiClient.get('/schedule-templates', { params: filters }).then((res) => res.data.data);
export const getTemplate = (id) => apiClient.get(`/schedule-templates/${id}`).then((res) => res.data.data);
export const updateTemplate = (id, body) => apiClient.put(`/schedule-templates/${id}`, body).then((res) => res.data.data);
export const listEligibleStudents = (id) => apiClient.get(`/schedule-templates/${id}/students`).then((res) => res.data.data);
export const assignStudent = (id, studentProfileId) => apiClient.post(`/schedule-templates/${id}/assign`, { studentProfileId }).then((res) => res.data.data);
