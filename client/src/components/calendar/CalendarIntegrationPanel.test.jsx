import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import CalendarIntegrationPanel from './CalendarIntegrationPanel';
import { calendarIntegrationService } from '../../services/calendarIntegrationService';

vi.mock('../../services/calendarIntegrationService', () => ({
  calendarIntegrationService: {
    getConnections: vi.fn(),
    connect: vi.fn(),
    sync: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPanel = (entry = '/') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <CalendarIntegrationPanel />
    </MemoryRouter>,
  );

describe('CalendarIntegrationPanel (Req 116)', () => {
  it('lists connected calendar status and syncs a processed schedule', async () => {
    calendarIntegrationService.getConnections.mockResolvedValue([
      { provider: 'google', lastSyncedAt: '2026-11-18T10:00:00Z' },
    ]);
    calendarIntegrationService.sync.mockResolvedValue({ eventCount: 6 });
    renderPanel();

    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(screen.getByText(`Last synced: ${new Date('2026-11-18T10:00:00Z').toLocaleString()}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync schedule' }));

    expect(await screen.findByText('Google Calendar synced: 6 recurring events.')).toBeInTheDocument();
    expect(calendarIntegrationService.sync).toHaveBeenCalledWith('google');
    expect(calendarIntegrationService.getConnections).toHaveBeenCalledTimes(2);
  });

  it('shows the OAuth callback result and refreshes the connection list', async () => {
    calendarIntegrationService.getConnections.mockResolvedValue([]);
    renderPanel('/?calendar=connected&provider=google');

    expect(await screen.findByText('Google Calendar connected successfully.')).toBeInTheDocument();
    await waitFor(() => expect(calendarIntegrationService.getConnections).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Not connected')).toBeInTheDocument();
    expect(screen.queryByText('Microsoft Outlook')).not.toBeInTheDocument();
  });

  it('surfaces sync errors and supports retrying the connection list', async () => {
    calendarIntegrationService.getConnections.mockResolvedValue([
      { provider: 'google', lastSyncedAt: null },
    ]);
    calendarIntegrationService.sync.mockRejectedValue({
      response: { data: { message: 'A processed schedule for the current teaching term is required.' } },
    });
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Sync schedule' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A processed schedule for the current teaching term is required.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Refresh connection status' }));
    await waitFor(() => expect(calendarIntegrationService.getConnections).toHaveBeenCalledTimes(2));
  });
});
