import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { authService } from '../services/authService';

vi.mock('../services/authService', () => ({ authService: { getMe: vi.fn() } }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('restores the saved session once the database becomes available', async () => {
  vi.useFakeTimers();
  localStorage.setItem('token', 'session');
  const user = { id: 'student' };
  authService.getMe.mockRejectedValueOnce({ response: { status: 503 } }).mockResolvedValueOnce({ user });
  const view = renderHook(useAuth, { wrapper: AuthProvider });
  await act(async () => {});
  expect(localStorage.getItem('token')).toBe('session');
  expect(view.result.current.loading).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(view.result.current.user).toEqual(user);
  expect(view.result.current.loading).toBe(false);
});

it('clears a rejected session without retrying', async () => {
  localStorage.setItem('token', 'expired');
  authService.getMe.mockRejectedValueOnce({ response: { status: 401 } });
  const view = renderHook(useAuth, { wrapper: AuthProvider });
  await act(async () => {});
  expect(localStorage.getItem('token')).toBeNull();
  expect(view.result.current.loading).toBe(false);
});
