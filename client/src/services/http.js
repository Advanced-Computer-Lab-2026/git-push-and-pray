import axios from 'axios';

// If services/ already has a shared axios instance, delete this file and import that one instead.
const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api' });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('token'); // adjust to however the login feature stores the token
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default http;
