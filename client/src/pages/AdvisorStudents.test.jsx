import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import apiClient from '../services/apiClient';
import AdvisorStudents from './AdvisorStudents';
import AdvisorStudentDetails from './AdvisorStudentDetails';

vi.mock('../services/apiClient', () => ({ default: { get: vi.fn() } }));
afterEach(cleanup);

it('opens a student by name and restores the filtered list with the back button', async () => {
  const student = { studentId: '99-90009', fullName: 'Adam Hany', userId: 'student-9', major: 'DMET' };
  apiClient.get.mockImplementation(async path => {
    if (path.endsWith('/filter-options')) return { data: { data: {
      advisors: [], majors: ['DMET'], advisingReasons: [], scheduleStatuses: [], pendingRequestTypes: [],
    } } };
    if (path.endsWith('/99-90009')) return { data: { data: student } };
    if (path.endsWith('/advising-overview')) return { data: { data: { scheduleStatus: 'Draft' } } };
    return { data: { data: { students: [student], pagination: { total: 21, totalPages: 3 } } } };
  });

  render(<MemoryRouter initialEntries={['/advisor/students?q=Adam&major=DMET&page=2']}>
    <Routes>
      <Route path="/advisor/students" element={<AdvisorStudents />} />
      <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
    </Routes>
  </MemoryRouter>);

  const nameLink = await screen.findByRole('link', { name: 'Adam Hany' });
  expect(nameLink.textContent.trim()).toBe('Adam Hany');
  expect(screen.getByRole('columnheader', { name: 'Student ID' })).toBeTruthy();
  expect(screen.getByRole('cell', { name: '99-90009' })).toBeTruthy();
  fireEvent.click(nameLink);
  const heading = await screen.findByRole('heading', { name: 'Adam Hany' });
  const backButton = screen.getByRole('button', { name: 'Back to students' });
  expect(backButton.nextElementSibling).toBe(heading.closest('header'));
  expect(await screen.findByText('Draft')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Transcript' }).getAttribute('href')).toBe('/transcript/student-9');
  fireEvent.click(backButton);

  await screen.findByRole('link', { name: 'Adam Hany' });
  expect(screen.getByRole('searchbox', { name: 'Search students' }).value).toBe('Adam');
  expect(screen.getByRole('combobox', { name: 'Major' }).value).toBe('DMET');
  expect(screen.getByText('Page 2 of 3')).toBeTruthy();
});
