import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import CataloguePage from './CataloguePage';
import { courseService } from '../services/courseService';
import { termService } from '../services/termService';
import { offeringService } from '../services/offeringService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'administrator' } }),
}));

vi.mock('../services/courseService', () => ({
  courseService: { getCourses: vi.fn() },
}));

vi.mock('../services/termService', () => ({
  termService: { getTerms: vi.fn() },
}));

vi.mock('../services/offeringService', () => ({
  offeringService: {
    getOfferings: vi.fn(),
    getFormOptions: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CataloguePage course offerings tab', () => {
  it('renders course offering management when the tab is selected', async () => {
    courseService.getCourses.mockResolvedValue({ data: [] });
    termService.getTerms.mockResolvedValue({
      data: [{ _id: 'term-1', season: 'Fall', academicYear: '2026' }],
    });
    offeringService.getOfferings.mockResolvedValue([]);
    offeringService.getFormOptions.mockResolvedValue({ courses: [], instructors: [] });

    render(<CataloguePage />);

    fireEvent.click(screen.getByRole('button', { name: /Course Offerings/ }));

    expect(await screen.findByRole('heading', { name: 'Course Offerings' })).toBeInTheDocument();
  });
});
