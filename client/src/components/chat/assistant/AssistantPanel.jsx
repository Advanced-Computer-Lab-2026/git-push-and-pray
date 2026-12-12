import ChatSignal from '../ChatSignal';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { useNotifications } from '../../../context/NotificationContext';
import { useAssistant } from './useAssistant';
import { useVoice } from './useVoice';
import { isNo, isYes } from './commandParser';
import { groupCommands } from './commandCategories';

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
  const aloud = useRef(false);
  const [clarification, setClarification] = useState('');
  const retried = useRef(false);
  const heard = useRef(''); // a low-confidence transcript waiting for "did you say…?"
  const [filter, setFilter] = useState('');
  const logRef = useRef(null);
  const inputRef = useRef(null);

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
    retried.current = false;
    if (!byVoice) heard.current = '';
    setClarification('');
    setInput('');
    setFilter('');
    const reply = await assistant.send(text);
    if (!reply) return;
    if (aloud.current) {
      // In a spoken conversation, listen again automatically when the assistant asked something.
      voice.speak(reply, { onEnd: () => { if (byVoice && assistant.isWaiting()) voice.start(); } });
    }
  };

  const ask = (prompt, { listen = true } = {}) => {
    setClarification(prompt);
    if (!aloud.current) return;
    voice.speak(prompt, { onEnd: () => { if (listen) voice.start(); } });
  };

  const voice = useVoice({
    onFinal: (text) => {
      const guess = heard.current;
      heard.current = '';
      if (guess && isYes(text)) return submit(guess, { byVoice: true });
      if (guess && isNo(text)) return ask('Okay, please say it again.');
      return submit(text, { byVoice: true });
    },
    onUnclear: (transcript) => {
      // Not sure what was said: check the words with the user instead of guessing.
      if (transcript) {
        heard.current = transcript;
        setInput(transcript);
        return ask(`Did you say "${transcript}"? Say yes, or say it again.`);
      }
      const retry = !retried.current;
      retried.current = true;
      return ask('I did not catch that. Could you repeat it?', { listen: retry });
    },
  });

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [assistant.messages, assistant.busy, voice.interim]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const lastIndex = assistant.messages.length - 1;

  return (
    <>
      <div className={`chat-log${assistant.messages.length === 0 ? ' chat-log-empty' : ''}`} ref={logRef} aria-live="polite">
        {assistant.messages.length === 0 && (
          <div className="chat-empty assistant-empty">
            <div className="assistant-visual">
              <span className="assistant-orbit assistant-orbit-one" />
              <span className="assistant-orbit assistant-orbit-two" />
              <ChatSignal active={voice.speechActive} level={voice.level} speaking={voice.speaking} />
            </div>
            <p className="chat-eyebrow">Your campus, a little simpler</p>
            <h3>What would you like to take care of?</h3>
            <p>Ask in your own words. Review every change before it happens.</p>
            <p className="chat-prompt-label">Quick starts <span>Choose a task</span></p>

            <div className="chat-starters">
              {assistant.examples.map((example) => (
                <button key={example} type="button" className="chat-starter" onClick={() => submit(example)}>
                  {example}
                </button>
              ))}
            </div>
            <div className="assistant-trust-note">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 2.5 16 5v4.4c0 3.8-2.5 6.5-6 8.1-3.5-1.6-6-4.3-6-8.1V5l6-2.5Z" />
                <path d="m7.2 9.8 1.8 1.8 3.8-4" />
              </svg>
              Nothing changes until you confirm
            </div>
          </div>
        )}

        {assistant.messages.map((message, index) => (
          <div key={index} className={['chat-message', `is-${message.role}`, message.done && 'is-done', message.confirm && 'is-confirm', message.clarify && 'is-clarify', message.thinking && 'is-thinking'].filter(Boolean).join(' ')}>
            <span className="sr-only">{message.role === 'user' ? 'You said:' : 'Assistant said:'}</span>
            <div className="chat-bubble">
              {message.confirm && <span className="chat-kicker">Please confirm</span>}
              {message.clarify && <span className="chat-kicker">Did you mean…</span>}
              {message.commands ? <p>Choose a task for your account, or type it in your own words.</p> : message.content.split('\n\n').map((paragraph, i) => <p key={i}>{paragraph}</p>)}
            </div>
            {message.ai && <span className="chat-ai-tag">{message.ai === 'local' ? 'Understood by local Ollama' : 'Understood by hosted LLM API'}</span>}
            {index === lastIndex && message.commands && (
              <div className="chat-command-list">
                <label>Find a command
                  <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
                </label>
                {(() => {
                  const query = filter.trim().toLowerCase();
                  const groups = groupCommands(message.commands.filter(({ description, example, category = '' }) => (description + example + category).toLowerCase().includes(query)));
                  if (groups.length === 0) return <p className="chat-command-empty">No matching commands.</p>;
                  return groups.map(({ category, commands }) => (
                    <details key={category} className="chat-command-group" open={Boolean(query) || groups.length === 1}>
                      <summary>{category} <span>{commands.length}</span></summary>
                      <div className="chat-starters">
                        {commands.map(({ example, description }) => (
                          <button type="button" key={example} className="chat-starter" onClick={() => { setInput(example); inputRef.current?.focus(); }}>{description}</button>
                        ))}
                      </div>
                    </details>
                  ));
                })()}
                <p>On an open page, try "list page controls" or "press Save".</p>
              </div>
            )}
            {index === lastIndex && message.options && (
              <div className="chat-starters chat-options">
                {message.options.map((label, i) => (
                  <button key={label} type="button" className="chat-starter chat-option" disabled={assistant.busy} onClick={() => submit(String(i + 1))}>
                    <span className="chat-option-number" aria-hidden="true">{i + 1}</span>
                    <span>{label.replace(/^\d+\.\s*/, '')}</span>
                  </button>
                ))}
              </div>
            )}
            {message.suggestions?.length > 0 && (
              <div className="chat-links">
                {message.suggestions.map(({ label, command }) => (
                  <button key={command} type="button" className="chat-link" disabled={assistant.busy} onClick={() => submit(command)}>
                    {label} →
                  </button>
                ))}
              </div>
            )}
            {index === lastIndex && message.confirm && (
              <div className="chat-confirm" role="group" aria-label="Confirm action">
                <button type="button" className="btn-primary btn-sm" disabled={assistant.busy} onClick={() => submit('yes')}>Yes, do it</button>
                <button type="button" className="btn-secondary btn-sm" disabled={assistant.busy} onClick={() => submit('cancel')}>Cancel</button>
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
        {clarification && <p className="chat-bubble chat-clarify" role="status">{clarification}</p>}
        {voice.listening && (
          <p className="chat-footnote" role="status">{assistant.messages.length > 0 && <ChatSignal active={voice.speechActive} level={voice.level} />} Listening… {voice.interim && <em>“{voice.interim}”</em>}</p>
        )}
        {!voice.listening && voice.speaking && assistant.messages.length > 0 && (
          <p className="chat-footnote" role="status">
            <ChatSignal speaking /> Reading the reply aloud…{' '}
            <button type="button" className="chat-link" onClick={voice.stopSpeaking}>Stop</button>
          </p>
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
          placeholder={voice.listening ? 'Listening…' : 'Type a command'}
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
            onClick={() => { retried.current = false; if (voice.listening) voice.stop(); else voice.start(); }}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? 'Stop listening' : 'Speak a command'}
            disabled={assistant.busy}
          >
            <MicIcon on={voice.listening} />
          </button>
        )}
        <button type="submit" className="chat-send" disabled={assistant.busy || !input.trim()}>Send</button>
      </form>
      <p className="chat-footnote assistant-footer">
        {voice.canSpeak && (
          <label>
            <input type="checkbox" checked={readAloud} onChange={(event) => { aloud.current = event.target.checked; setReadAloud(event.target.checked); if (!event.target.checked) voice.stopSpeaking(); }} />{' '}
            Read replies aloud
          </label>
        )}
        <span>Using your account permissions</span>
      </p>
    </>
  );
}
