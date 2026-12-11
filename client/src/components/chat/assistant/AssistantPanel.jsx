import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { useNotifications } from '../../../context/NotificationContext';
import { useAssistant } from './useAssistant';
import { useVoice } from './useVoice';

const MicIcon = ({ on }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
  </svg>
);

/** "Do it for me" mode: performs website tasks from typed or spoken commands, with confirmation. */
export default function AssistantPanel({ onNavigate }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { markAllAsRead } = useNotifications();
  const [input, setInput] = useState('');
  const [readAloud, setReadAloud] = useState(false);
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const handsFree = useRef(false);

  const assistant = useAssistant({
    role: user?.role?.toLowerCase(),
    userId: user?._id ?? user?.id,
    navigate: (to) => {
      navigate(to);
      onNavigate?.(to);
    },
    logout,
    markAllNotificationsRead: markAllAsRead,
  });

  const submit = async (text, { byVoice = false } = {}) => {
    setInput('');
    handsFree.current = byVoice;
    const reply = await assistant.send(text);
    if (!reply) return;
    if (byVoice || readAloud) {
      // In a spoken conversation, listen again automatically when the assistant asked something.
      voice.speak(reply, { onEnd: () => { if (byVoice && assistant.isWaiting()) voice.start(); } });
    }
  };

  const voice = useVoice({ onFinal: (text) => submit(text, { byVoice: true }) });

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [assistant.messages, assistant.busy, voice.interim]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const lastIndex = assistant.messages.length - 1;

  return (
    <>
      <div className="chat-log" ref={logRef} aria-live="polite">
        {assistant.messages.length === 0 && (
          <div className="chat-empty">
            <p>
              Tell me what to do, by typing or with the microphone. I ask for anything I am missing and
              always check with you before changing something.
            </p>
            <p className="chat-empty-label">Try one of these:</p>
            <div className="chat-starters">
              {assistant.examples.map((example) => (
                <button key={example} type="button" className="chat-starter" onClick={() => submit(example)}>
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {assistant.messages.map((message, index) => (
          <div key={index} className={`chat-message is-${message.role}`}>
            <span className="sr-only">{message.role === 'user' ? 'You said:' : 'Assistant said:'}</span>
            <div className="chat-bubble">
              {message.content.split('\n\n').map((paragraph, i) => <p key={i}>{paragraph}</p>)}
            </div>
            {index === lastIndex && message.options && (
              <div className="chat-starters">
                {message.options.map((label, i) => (
                  <button key={label} type="button" className="chat-starter" disabled={assistant.busy} onClick={() => submit(String(i + 1))}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            {index === lastIndex && message.confirm && (
              <div className="chat-confirm" role="group" aria-label="Confirm action">
                <button type="button" className="chat-text-button" disabled={assistant.busy} onClick={() => submit('yes')}>Yes, do it</button>
                <button type="button" className="chat-text-button is-danger" disabled={assistant.busy} onClick={() => submit('cancel')}>Cancel</button>
              </div>
            )}
          </div>
        ))}

        {assistant.busy && (
          <div className="chat-message is-assistant">
            <div className="chat-bubble chat-typing" role="status">
              <span className="sr-only">Assistant is working</span>
              <span className="chat-dot" aria-hidden="true" />
              <span className="chat-dot" aria-hidden="true" />
              <span className="chat-dot" aria-hidden="true" />
            </div>
          </div>
        )}
        {voice.listening && (
          <p className="chat-footnote" role="status">Listening… {voice.interim && <em>“{voice.interim}”</em>}</p>
        )}
        {voice.error && <p className="chat-error" role="alert"><span aria-hidden="true">⚠ </span>{voice.error}</p>}
      </div>

      <form
        className="chat-input-row"
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
      >
        <label htmlFor="assistant-input" className="sr-only">Tell the assistant what to do</label>
        <textarea
          id="assistant-input"
          ref={inputRef}
          rows={1}
          value={input}
          maxLength={500}
          placeholder={voice.listening ? 'Listening…' : 'e.g. "Open my wallet"'}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit(input);
            }
          }}
          disabled={assistant.busy}
        />
        {voice.canListen && (
          <button
            type="button"
            className={`chat-icon-button chat-mic ${voice.listening ? 'is-listening' : ''}`}
            onClick={() => (voice.listening ? voice.stop() : voice.start())}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? 'Stop listening' : 'Speak a command'}
            disabled={assistant.busy}
          >
            <MicIcon on={voice.listening} />
          </button>
        )}
        <button type="submit" className="chat-send" disabled={assistant.busy || !input.trim()}>Send</button>
      </form>
      <p className="chat-footnote">
        {voice.canSpeak && (
          <label>
            <input type="checkbox" checked={readAloud} onChange={(event) => { setReadAloud(event.target.checked); if (!event.target.checked) voice.stopSpeaking(); }} />{' '}
            Read replies aloud
          </label>
        )}
        {' '}Actions use your own account and permissions, and changes always ask you first.
      </p>
    </>
  );
}
