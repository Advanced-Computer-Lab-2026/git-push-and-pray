import axios from 'axios';
import { apiClient } from './apiClient';

export const courseService = {
  async validateCourseImport(file) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await apiClient.post('/admin/courses/import/validate', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data.data;
  },

  async importCourses(file) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await apiClient.post('/admin/courses/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data.data;
  }
};
