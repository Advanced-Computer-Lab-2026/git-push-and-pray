import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('apiClient authentication', () => {
  it('sends the saved token and includes credentials for cookie authentication', async () => {
    expect(apiClient.defaults.baseURL).toBe('/api');

    localStorage.setItem('token', 'student-session-token');
    const adapter = vi.fn(async (config) => ({
      config,
      data: {},
      headers: {},
      status: 200,
      statusText: 'OK',
    }));
    const previousAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = adapter;

    try {
      await apiClient.get('/view_advisor_wallet_bal_trans');
      const requestConfig = adapter.mock.calls[0][0];

      expect(requestConfig.headers.get('Authorization')).toBe('Bearer student-session-token');
      expect(requestConfig.withCredentials).toBe(true);
      expect(requestConfig.url).toBe('/view_advisor_wallet_bal_trans');
    } finally {
      apiClient.defaults.adapter = previousAdapter;
    }
  });
});
