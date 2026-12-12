import { apiClient } from './apiClient';

// Opportunities API. Every call returns `data.data` or throws an Error with the server message.
async function call(method, url, { body, params } = {}) {
  try {
    const { data } = await apiClient.request({ method, url: `/opportunities${url}`, data: body, params });
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Opportunity request failed.');
  }
}

/** Saves the certificate PDF of a completed opportunity. */
async function downloadCertificate(signupId) {
  let blob;
  try {
    const response = await apiClient.get(`/opportunities/sign-ups/${signupId}/certificate`, { responseType: 'blob' });
    blob = response.data;
  } catch (error) {
    // Error bodies arrive as a Blob too; read the JSON message out of it.
    const text = await error.response?.data?.text?.().catch(() => '');
    let message = '';
    try {
      message = JSON.parse(text || '{}').message;
    } catch {
      message = '';
    }
    throw new Error(message || 'Could not download the certificate.');
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `certificate-${signupId.toUpperCase()}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const opportunityApi = {
  // Students
  open: (params) => call('get', '', { params }),
  mySignups: (page) => call('get', '/sign-ups/me', { params: { page } }),
  signUp: (id) => call('post', `/${id}/sign-ups`),
  optOut: (signupId) => call('post', `/sign-ups/${signupId}/opt-out`),
  downloadCertificate,
  // Administrator
  all: (params) => call('get', '/manage', { params }),
  create: (opportunity) => call('post', '', { body: opportunity }),
  update: (id, opportunity) => call('put', `/${id}`, { body: opportunity }),
  signups: (id, page) => call('get', `/${id}/sign-ups`, { params: { page } }),
  decideCompletions: (id, signupIds, decision) => call('post', `/${id}/completions`, { body: { signupIds, decision } }),
};
