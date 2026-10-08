import axios from 'axios';

// Skip this file if your team already has a shared axios instance - just import that one instead.
const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api' });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('token'); // adjust to however the login feature stores the JWT
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Downloads a file from an authenticated endpoint (a plain <a href> cannot send the token)
export async function downloadFile(url, filename, params) {
  const response = await http.get(url, { params, responseType: 'blob' });
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export default http;
