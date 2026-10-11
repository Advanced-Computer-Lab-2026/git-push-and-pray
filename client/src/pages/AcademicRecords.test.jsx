// Reqs 53-55: academic history / transcript routing, ownership redirects and Back navigation.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AcademicHistoryPage from './AcademicHistory';
import TranscriptPage from './TranscriptPage';
import { getAcademicHistory } from '../services/academicRecordsService';
import { getTranscript, getTranscriptYears } from '../services/transcriptService';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../services/academicRecordsService', () => ({ getAcademicHistory: vi.fn() }));
vi.mock('../services/transcriptService', () => ({
  getTranscriptYears: vi.fn(),
  getTranscript: vi.fn(),
  downloadTranscriptPdf: vi.fn(),
}));

const HISTORY = {
  fullName: 'Salma Youssef',
  studentNumber: '52-10002',
  major: 'DMET',
  gpa: 2.1,
  currentSemester: 6,
  completedHours: 120,
  advisor: { fullName: 'Mona Adel' },
  completed: [{ code: 'CSEN 102', name: 'Intro', creditHours: 6, grade: 'A', term: 'Winter 2023/2024' }],
  current: [],
  remaining: [{ code: 'DMET 602', name: 'Graphics', creditHours: 6, prerequisites: [{ code: 'DMET 502' }], offeringSeasons: ['Spring'] }],
};

const renderAt = (role, entry) => {
  useAuth.mockReturnValue({ user: { id: 'own-id', role } });
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/academic-history" element={<AcademicHistoryPage />} />
        <Route path="/academic-history/:studentId" element={<AcademicHistoryPage />} />
        <Route path="/transcript" element={<TranscriptPage />} />
        <Route path="/transcript/:studentId" element={<TranscriptPage />} />
        <Route path="/advisor/students/:studentId" element={<p>Student details page</p>} />
        <Route path="/students" element={<p>Student directory page</p>} />
      </Routes>
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Academic records navigation (Reqs 53-55)', () => {
  it('sends an advising student who opens another student\'s URL to their own records', async () => {
    getAcademicHistory.mockResolvedValue(HISTORY);
    renderAt('advising-student', '/academic-history/someone-else');

    expect(await screen.findByRole('heading', { name: 'My academic history' })).toBeInTheDocument();
    expect(getAcademicHistory).toHaveBeenCalledWith('own-id');
    expect(getAcademicHistory).not.toHaveBeenCalledWith('someone-else');
  });

  it('shows remaining-course credit hours, prerequisites and offering season, and returns to the advisor\'s student details', async () => {
    getAcademicHistory.mockResolvedValue(HISTORY);
    renderAt('advisor', {
      pathname: '/academic-history/student-2',
      state: { back: { to: '/advisor/students/52-10002?q=Salma', label: 'Back to student details' } },
    });

    expect(await screen.findByText('DMET 602')).toBeInTheDocument();
    expect(screen.getByText('DMET 502')).toBeInTheDocument();
    expect(screen.getByText('Spring')).toBeInTheDocument();
    expect(screen.getByText(/Advisor: Mona Adel/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: '← Back to student details' }));
    expect(await screen.findByText('Student details page')).toBeInTheDocument();
  });

  it('chains Back from the transcript to the history and then to the Student Directory', async () => {
    getAcademicHistory.mockResolvedValue(HISTORY);
    getTranscriptYears.mockResolvedValue([]);
    renderAt('coordinator', {
      pathname: '/academic-history/student-2',
      state: { back: { to: '/students', label: 'Back to Student Directory' } },
    });

    fireEvent.click(await screen.findByRole('link', { name: 'View transcript by academic year' }));
    fireEvent.click(await screen.findByRole('link', { name: '← Back to academic history' }));
    fireEvent.click(await screen.findByRole('link', { name: '← Back to Student Directory' }));
    expect(await screen.findByText('Student directory page')).toBeInTheDocument();
  });

  it('loads the selected academic year with its makeup results in order', async () => {
    getTranscriptYears.mockResolvedValue(['2024/2025', '2025/2026']);
    getTranscript.mockResolvedValue([
      { season: 'Second Makeup', courses: [{ code: 'CSEN 301', name: 'DS', creditHours: 6, grade: '57%' }] },
      { season: 'Winter', courses: [{ code: 'CSEN 301', name: 'DS', creditHours: 6, grade: 'F' }] },
      { season: 'First Makeup', courses: [{ code: 'CSEN 301', name: 'DS', creditHours: 6, grade: '41%' }] },
    ]);
    renderAt('advising-student', '/transcript');

    await screen.findByRole('option', { name: '2025/2026' });
    fireEvent.change(screen.getByLabelText('Academic Year:'), { target: { value: '2025/2026' } });

    expect(await screen.findByRole('heading', { name: 'Second Makeup' })).toBeInTheDocument();
    expect(getTranscript).toHaveBeenCalledWith('own-id', '2025/2026');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent))
      .toEqual(['Winter', 'First Makeup', 'Second Makeup']);
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
  });
});
