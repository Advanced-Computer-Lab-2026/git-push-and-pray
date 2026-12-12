import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { getNavigationLinks } from '../../components/layout/navigation';
import { opportunityApi } from '../../services/opportunityService';
import ManageOpportunitiesPage from './ManageOpportunitiesPage';
import OpportunitiesPage from './OpportunitiesPage';

vi.mock('../../services/opportunityService', () => ({
  opportunityApi: {
    open: vi.fn(), mySignups: vi.fn(), signUp: vi.fn(), optOut: vi.fn(), downloadCertificate: vi.fn(),
    all: vi.fn(), create: vi.fn(), update: vi.fn(), signups: vi.fn(), decideCompletions: vi.fn(),
  },
}));

const NURSERY = {
  _id: 'o1', title: 'Nursery Babysitter', department: 'GUC Nursery', category: 'childcare',
  description: 'Look after the children of teaching assistants.', commitment: 'Two afternoons a week',
  startDate: '2027-02-06T00:00:00.000Z', endDate: '2027-05-28T00:00:00.000Z', durationLabel: 'Whole semester (16 weeks)',
  pay: 3000, places: 8, placesTaken: 2, placesLeft: 6, status: 'open', hasStarted: false, hasEnded: false, signedUp: false,
};
const USHER = { ...NURSERY, _id: 'o2', title: 'Graduation Usher', durationLabel: '2 weeks', placesLeft: 0 };
const list = (items) => ({ items, pagination: { totalPages: 1 } });
const signup = (_id, status, title, extra = {}) => ({ _id, status, opportunity: { ...NURSERY, title, ...extra } });

beforeEach(() => {
  opportunityApi.open.mockResolvedValue(list([NURSERY, USHER]));
  opportunityApi.mySignups.mockResolvedValue(list([]));
  opportunityApi.all.mockResolvedValue(list([NURSERY]));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const renderPage = (page) => render(<MemoryRouter>{page}</MemoryRouter>);

describe('navigation', () => {
  it('links both kinds of student to the opportunities and the administrator to their management', () => {
    for (const role of ['normal-student', 'advising-student']) {
      expect(getNavigationLinks(role).map((link) => link.to)).toContain('/opportunities');
    }
    expect(getNavigationLinks('administrator').map((link) => link.to)).toContain('/opportunities/manage');
    for (const role of ['advisor', 'coordinator']) {
      expect(getNavigationLinks(role).some((link) => link.to.startsWith('/opportunities'))).toBe(false);
    }
  });
});

describe('OpportunitiesPage', () => {
  it('shows duration, pay and certificate terms, and blocks a full opportunity', async () => {
    renderPage(<OpportunitiesPage />);

    const card = within(await screen.findByRole('article', { name: 'Nursery Babysitter' }));
    expect(card.getByText('Look after the children of teaching assistants.')).toBeInTheDocument();
    expect(card.getByText('Whole semester (16 weeks)')).toBeInTheDocument();
    expect(card.getByText('6 Feb 2027 to 28 May 2027')).toBeInTheDocument();
    expect(card.getByText('3,000 EGP')).toBeInTheDocument();
    expect(card.getByText('6 left')).toBeInTheDocument();
    expect(card.getByText(/awarded when you complete the full duration/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No places left: Graduation Usher' })).toBeDisabled();
    expect(screen.getByText(/have not signed up for anything yet/)).toBeInTheDocument();
  });

  it('signs up and then lists the sign-up', async () => {
    opportunityApi.signUp.mockResolvedValue({});
    renderPage(<OpportunitiesPage />);
    const button = await screen.findByRole('button', { name: 'Sign up: Nursery Babysitter' });

    opportunityApi.open.mockResolvedValue(list([{ ...NURSERY, signedUp: true }]));
    opportunityApi.mySignups.mockResolvedValue(list([signup('s1', 'active', 'Nursery Babysitter')]));
    fireEvent.click(button);

    expect(await screen.findByRole('button', { name: 'Opt out of Nursery Babysitter' })).toBeInTheDocument();
    expect(opportunityApi.signUp).toHaveBeenCalledWith('o1');
    expect(await screen.findByRole('button', { name: 'Signed up: Nursery Babysitter' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('You are signed up for Nursery Babysitter.');
  });

  it('shows why a sign-up was refused and reloads the list', async () => {
    opportunityApi.signUp.mockRejectedValue(new Error('All places for this opportunity are taken.'));
    renderPage(<OpportunitiesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign up: Nursery Babysitter' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('All places for this opportunity are taken.');
    expect(opportunityApi.open).toHaveBeenCalledTimes(2);
  });

  it('opts out only after the student confirms losing the certificate', async () => {
    opportunityApi.mySignups.mockResolvedValue(list([signup('s1', 'active', 'Library Assistant', { hasStarted: true })]));
    opportunityApi.optOut.mockResolvedValue({});
    renderPage(<OpportunitiesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Opt out of Library Assistant' }));

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/will not get a certificate/)).toBeInTheDocument();
    expect(opportunityApi.optOut).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: 'Opt out' }));

    await waitFor(() => expect(opportunityApi.optOut).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('offers the certificate for a completed sign-up only', async () => {
    opportunityApi.mySignups.mockResolvedValue(list([
      signup('s1', 'completed', 'Done', { hasStarted: true, hasEnded: true }),
      signup('s2', 'active', 'Unconfirmed', { hasStarted: true, hasEnded: true }),
      signup('s3', 'opted-out', 'Quit'),
      signup('s4', 'not-completed', 'Absent'),
    ]));
    renderPage(<OpportunitiesPage />);

    const buttons = await screen.findAllByRole('button', { name: /Download certificate/ });
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Download certificate for Done']);
    expect(screen.getByText('Waiting for confirmation')).toBeInTheDocument();
    expect(screen.getByText('Opted out')).toBeInTheDocument();
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(opportunityApi.downloadCertificate).toHaveBeenCalledWith('s1'));
  });
});

describe('ManageOpportunitiesPage', () => {
  it('creates an opportunity with pay limited to 2000 to 3500 EGP', async () => {
    opportunityApi.create.mockResolvedValue({});
    renderPage(<ManageOpportunitiesPage />);
    fireEvent.click(screen.getByRole('button', { name: 'New opportunity' }));

    const dialog = within(screen.getByRole('dialog'));
    const fill = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    const pay = dialog.getByLabelText('Pay in EGP (2000 to 3500)');
    expect(pay).toHaveAttribute('min', '2000');
    expect(pay).toHaveAttribute('max', '3500');
    fill('Title', 'Career Fair Crew');
    fill('Department', 'Career Center');
    fill('Category', 'events');
    fill('Description', 'Help at the booths.');
    fill('First day', '2027-03-01');
    fill('Last day', '2027-03-14');
    fireEvent.change(pay, { target: { value: '2200' } });
    fireEvent.submit(dialog.getByLabelText('Title').form);

    await waitFor(() => expect(opportunityApi.create).toHaveBeenCalledWith({
      title: 'Career Fair Crew', department: 'Career Center', category: 'events', description: 'Help at the booths.', commitment: '',
      startDate: '2027-03-01', endDate: '2027-03-14', type: 'paid', pay: 2200, places: null, status: 'open',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('creates unpaid volunteering without a pay field', async () => {
    opportunityApi.create.mockResolvedValue({});
    renderPage(<ManageOpportunitiesPage />);
    fireEvent.click(screen.getByRole('button', { name: 'New opportunity' }));

    const dialog = within(screen.getByRole('dialog'));
    const fill = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    fill('Type', 'volunteer');
    expect(dialog.queryByLabelText('Pay in EGP (2000 to 3500)')).toBeNull();
    expect(dialog.getByText(/Unpaid\. Students volunteer/)).toBeInTheDocument();
    fill('Title', 'Open Day Guide');
    fill('Department', 'Admissions');
    fill('Category', 'events');
    fill('Description', 'Show visitors around.');
    fill('First day', '2027-03-01');
    fill('Last day', '2027-03-02');
    fireEvent.submit(dialog.getByLabelText('Title').form);

    await waitFor(() => expect(opportunityApi.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'volunteer', pay: 0 })));
  });

  it('confirms completion only for an opportunity that has ended', async () => {
    const ended = { ...NURSERY, _id: 'o3', title: 'Exam Desk', hasStarted: true, hasEnded: true };
    opportunityApi.all.mockResolvedValue(list([NURSERY, ended]));
    opportunityApi.signups.mockResolvedValue(list([
      { _id: 's1', status: 'active', student: { fullName: 'Nada Ali' }, studentId: '58-1' },
      { _id: 's2', status: 'opted-out', student: { fullName: 'Omar Sami' }, studentId: '58-2' },
    ]));
    opportunityApi.decideCompletions.mockResolvedValue({ updated: 1 });
    renderPage(<ManageOpportunitiesPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign-ups for Nursery Babysitter' }));
    expect(await screen.findByText(/You can confirm completion after the last day, 28 May 2027/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm completion/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));

    expect(screen.queryByRole('button', { name: 'Edit Exam Desk' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign-ups for Exam Desk' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Nada Ali' }));
    expect(screen.queryByRole('checkbox', { name: 'Select Omar Sami' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion (1)' }));
    await waitFor(() => expect(opportunityApi.decideCompletions).toHaveBeenCalledWith('o3', ['s1'], 'completed'));
  });
});
