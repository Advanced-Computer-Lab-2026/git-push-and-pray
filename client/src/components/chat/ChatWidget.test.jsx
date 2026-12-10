import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ChatWidget, { STARTER_QUESTIONS } from './ChatWidget';
import { deleteChatSession, getChatSession, getChatStatus, sendChatMessage } from '../../services/chatService';

vi.mock('../../services/chatService', () => ({
  sendChatMessage: vi.fn(),
  getChatStatus: vi.fn(),
  getChatSession: vi.fn(),
  deleteChatSession: vi.fn(),
}));

const PLAN = {
  status: 'feasible',
  targetGpa: 2.7,
  currentGpa: 2.9,
  projectedGpa: 2.7,
  termsUsed: 1,
  rows: [
    { code: 'CSEN 1003', name: 'Compiler', creditHours: 6, targetGrade: 3.0, letter: 'C', cap: 3.0, locked: true },
    { code: 'CSEN 601', name: 'Computer Networks', creditHours: 4, targetGrade: 1.7, letter: 'B+', cap: null, locked: false },
  ],
  assumptions: ['Projections are estimates, not guarantees.'],
  warnings: [],
};

const renderWidget = () =>
  render(
    <MemoryRouter>
      <ChatWidget userId="u1" />
    </MemoryRouter>,
  );

beforeEach(() => {
  window.sessionStorage.clear();
  getChatStatus.mockResolvedValue({ available: true, mode: 'llm' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ChatWidget (Feature 2)', () => {
  it('opens from the floating button and shows starter questions', async () => {
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    expect(await screen.findByRole('dialog', { name: 'Ask the Advisor chat' })).toBeInTheDocument();
    for (const question of STARTER_QUESTIONS) expect(screen.getByRole('button', { name: question })).toBeInTheDocument();
    expect(await screen.findByText('AI assistant on')).toBeInTheDocument();
  });

  it('sends a starter question and shows the reply with a roadmap link', async () => {
    sendChatMessage.mockResolvedValue({
      sessionId: 's1',
      reply: 'CSEN 301 Data Structures directly unlocks CSEN 602 Operating Systems.',
      mode: 'llm',
      plan: null,
      links: [{ label: 'View CSEN 301 on my roadmap', to: '/roadmap?highlight=CSEN%20301' }],
    });
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    fireEvent.click(await screen.findByRole('button', { name: 'What does Data Structures unlock?' }));

    expect(sendChatMessage).toHaveBeenCalledWith('What does Data Structures unlock?', null);
    expect(await screen.findByText(/directly unlocks CSEN 602/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View CSEN 301 on my roadmap/ })).toHaveAttribute('href', '/roadmap?highlight=CSEN%20301');
    expect(window.sessionStorage.getItem('askAdvisorSession:u1')).toBe('s1');
  });

  it('shows a GPA plan as a table with caps marked', async () => {
    sendChatMessage.mockResolvedValue({ sessionId: 's1', reply: 'Here is your plan.', mode: 'llm', plan: PLAN, links: [] });
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    fireEvent.change(await screen.findByLabelText('Your question'), { target: { value: 'Plan my GPA to 2.7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const table = await screen.findByRole('table');
    const compilerRow = within(table).getByRole('row', { name: /CSEN 1003/ });
    expect(compilerRow).toHaveTextContent('3.0 (C)');
    expect(compilerRow).toHaveTextContent('🔒 3.0');
    expect(screen.getByText(/Projected 2.7/)).toBeInTheDocument();
  });

  it('shows the server error message, e.g. rate limiting', async () => {
    sendChatMessage.mockRejectedValue({ response: { data: { message: "You're sending messages too quickly." } } });
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Plan my GPA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('too quickly');
  });

  it('shows basic mode when the local model is offline', async () => {
    getChatStatus.mockResolvedValue({ available: false, mode: 'fallback' });
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    expect(await screen.findByText('AI offline: basic answers')).toBeInTheDocument();
  });

  it('restores a stored session and asks before clearing it', async () => {
    window.sessionStorage.setItem('askAdvisorSession:u1', 's9');
    getChatSession.mockResolvedValue({ sessionId: 's9', messages: [{ role: 'user', content: 'Earlier question' }] });
    deleteChatSession.mockResolvedValue({ deleted: true });
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Open Ask the Advisor' }));
    expect(await screen.findByText('Earlier question')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.getByText(/Clear this conversation/)).toBeInTheDocument();
    expect(deleteChatSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(deleteChatSession).toHaveBeenCalledWith('s9'));
    expect(screen.queryByText('Earlier question')).not.toBeInTheDocument();
  });
});
