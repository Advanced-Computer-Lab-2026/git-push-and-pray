import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import MailsPage from './MailsPage';

const { warningMail } = vi.hoisted(() => ({
  warningMail: {
    _id: 'warning-1',
    sender: 'GUC Advising System',
    subject: 'Academic Probation Warning',
    body: 'Your GPA has placed you on probation for two semesters.',
    type: 'probation_warning',
    sentAt: '2026-11-18T10:00:00Z',
    read: true,
    recipient: { email: 'student@example@student.guc.edu.eg' },
    triggeredBy: { fullName: 'GUC Advising System' },
  },
}));

vi.mock('../context/MailContext', () => ({
  useMail: () => ({
    mails: [warningMail],
    unreadCount: 0,
    selectedMail: warningMail,
    selectMail: vi.fn(),
    loading: false,
    error: '',
    fetchMails: vi.fn(),
    markAllMailsRead: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
});

describe('MailsPage (Req 118)', () => {
  it('highlights the probation warning and its termination consequence', () => {
    render(<MailsPage />);

    expect(screen.getByRole('heading', { name: 'Academic Probation Warning', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Academic Probation Warning', { selector: '.mail-type-badge' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'If you do not leave probation in the following semester, you may be exposed to termination from the university.',
    );
    expect(screen.getByText('Issued by:')).toBeInTheDocument();
  });
});
