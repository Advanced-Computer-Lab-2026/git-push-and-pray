import { apiClient } from './apiClient';

export const getTemplateOptions = (term) => apiClient.get('/schedule-templates/options', { params: term ? { term } : {} }).then((res) => res.data.data);
export const createTemplate = (body) => apiClient.post('/schedule-templates', body).then((res) => res.data.data);