import axios from 'axios';

/**
 * Pre-configured Axios instance for GUC Schedule Management API requests.
 * Explanatory note:
 * - withCredentials: true ensures HTTP-only cookies are included in cross-origin requests.
 * - Authorization interceptor dynamically attaches JWT tokens stored in localStorage.
 */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = typeof window !== 'undefined' ? window.localStorage.getItem('token') : null;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});



apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Graceful response formatting
    return Promise.reject(error);
  }
);
