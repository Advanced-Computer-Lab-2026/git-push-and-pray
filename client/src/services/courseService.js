import apiClient from './apiClient';

export const courseService = {
  async getCourses(params = {}) {
    const response = await apiClient.get('/courses', { params });
    return response.data;
  },

  async getCourseById(id) {
    const response = await apiClient.get(`/courses/${id}`);
    return response.data;
  },

  async createCourse(courseData) {
    const response = await apiClient.post('/courses', courseData);
    return response.data;
  },

  async updateCourse(id, courseData) {
    const response = await apiClient.put(`/courses/${id}`, courseData);
    return response.data;
  },

  async deleteCourse(id) {
    const response = await apiClient.delete(`/courses/${id}`);
    return response.data;
  },

  async validateCourseImport(file) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/admin/courses/import/validate', formData);
    return response.data.data;
  },

  async importCourses(file) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/admin/courses/import', formData);
    return response.data.data;
  },
};
