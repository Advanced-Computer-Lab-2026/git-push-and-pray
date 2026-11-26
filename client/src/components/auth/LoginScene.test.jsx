import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import LoginScene from './LoginScene';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rotates through the five calendars and holds the selected date during exploration', () => {
  vi.useFakeTimers();
  render(<LoginScene />);
  const role = screen.getByLabelText('Preview calendar for role');
  for (const next of ['advising-student', 'advisor', 'coordinator', 'administrator', 'normal-student']) {
    act(() => vi.advanceTimersByTime(8000));
    expect(role.value).toBe(next);
  }
  fireEvent.click(screen.getByRole('button', { name: /^Next deadline/ }));
  expect(screen.getByRole('button', { name: /Group swap deadline/ }).getAttribute('aria-expanded')).toBe('true');
  act(() => vi.advanceTimersByTime(8000));
  expect(role.value).toBe('normal-student');
});

it('advances one day per clock click and wraps from Friday to Saturday', () => {
  render(<LoginScene />);
  for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
    fireEvent.click(screen.getByRole('button', { name: 'Next day: ' + day }));
    expect(screen.getByRole('button', { name: new RegExp('^' + day + ',') }).getAttribute('aria-pressed')).toBe('true');
  }
  fireEvent.click(screen.getByRole('button', { name: /^Thursday,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Next day: Friday' }));
  expect(screen.getByText('No events scheduled.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /calendar preview/i })).toBeNull();
});

it('starts paused for reduced motion and allows manual role selection', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  render(<LoginScene />);
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByLabelText('Preview calendar for role').value).toBe('normal-student');
  fireEvent.change(screen.getByLabelText('Preview calendar for role'), { target: { value: 'advisor' } });
  expect(screen.getByRole('button', { name: /Advising deadline.*3 open schedules/ })).toBeTruthy();
  expect(screen.queryByLabelText('Filter by session type')).toBeNull();
});
