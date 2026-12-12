import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import AssistantPanel from './AssistantPanel';

const voiceHandlers = {};
const voice = { canListen: true, canSpeak: true, listening: false, interim: '', error: '', start: vi.fn(), stop: vi.fn(), stopSpeaking: vi.fn(), speak: vi.fn((text, { onEnd } = {}) => onEnd?.()) };
const send = vi.fn(async (text) => `You asked: ${text}`);

vi.mock('./useVoice', () => ({ useVoice: (handlers) => { Object.assign(voiceHandlers, handlers); return voice; } }));
vi.mock('./useAssistant', () => ({
  useAssistant: () => ({
    messages: [
      { role: 'assistant', content: 'I found 1 student.', ai: 'local', done: true, suggestions: [{ label: 'Open Ahmed Ali', command: 'open student 49-10005' }] },
      { role: 'assistant', content: 'Did you mean one of these?', clarify: true, options: ['1. Search students', '2. Open student details'] },
    ],
    busy: false, send, examples: [], isWaiting: () => false,
  }),
}));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'Coordinator', _id: 'u1' }, logout: vi.fn() }) }));
vi.mock('../../../context/NotificationContext', () => ({ useNotifications: () => ({ markAllAsRead: vi.fn() }) }));

const renderPanel = () => render(<MemoryRouter><AssistantPanel /></MemoryRouter>);
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('assistant panel', () => {
  it('checks unclear speech with the user before acting on it', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("checkbox", { name: "Read replies aloud" }));
    await act(async () => voiceHandlers.onUnclear('open nada elbehery'));
    expect(screen.getByRole('status')).toHaveTextContent('Did you say "open nada elbehery"?');
    expect(voice.speak).toHaveBeenLastCalledWith(expect.stringMatching(/did you say/i), expect.any(Object));
    expect(voice.start).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    await act(async () => voiceHandlers.onFinal('yes'));
    expect(send).toHaveBeenCalledWith('open nada elbehery');

    await act(async () => voiceHandlers.onUnclear('open nada'));
    await act(async () => voiceHandlers.onFinal('no'));
    expect(voice.speak).toHaveBeenLastCalledWith('Okay, please say it again.', expect.any(Object));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps spoken commands and clarification prompts silent while read aloud is off', async () => {
    renderPanel();
    await act(async () => voiceHandlers.onUnclear('open a student'));
    await act(async () => voiceHandlers.onFinal('yes'));
    expect(send).toHaveBeenCalledWith('open a student');
    expect(voice.speak).not.toHaveBeenCalled();
  });

  it('shows numbered choices and result shortcuts that run on click', async () => {
    renderPanel();
    expect(screen.getByText('Understood by local Ollama')).toBeInTheDocument();
    expect(screen.getByText('Did you mean…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open student details' }));
    expect(send).toHaveBeenLastCalledWith('2');
    fireEvent.click(screen.getByRole('button', { name: /Open Ahmed Ali/ }));
    expect(send).toHaveBeenLastCalledWith('open student 49-10005');
  });
});
