import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import CourseImportPage from './CourseImportPage';

afterEach(() => {
  cleanup();
});

describe('CourseImportPage', () => {
  it('reveals the CSV contract from the info button and restores focus when closed', () => {
    render(<CourseImportPage />);

    expect(screen.queryByRole('region', { name: 'CSV contract' })).not.toBeInTheDocument();
    expect(screen.queryByText('Admin home')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show CSV contract' }));

    expect(screen.getByRole('region', { name: 'CSV contract' })).toBeInTheDocument();
    expect(screen.getByText('courseCode')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('region', { name: 'CSV contract' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show CSV contract' })).toHaveFocus();
  });
});
