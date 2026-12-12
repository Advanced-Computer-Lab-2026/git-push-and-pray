import ChatSignal from './ChatSignal';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  deleteChatSession,
  getChatSession,
  getChatStatus,
  sendChatMessage,
} from '../../services/chatService';
import AssistantPanel from './assistant/AssistantPanel';
import './ChatWidget.css';

// Feature 2: floating "Ask the Advisor" chat for advising students, plus a "Do it for me"
// assistant for every role that performs website tasks from typed or spoken commands.

export const STARTER_QUESTIONS = [
  'Can I take Compilers next term?',
  'Plan my GPA',
  'What does Data Structures unlock?',
];
const MAX_LENGTH = 1000;
const storageKey = (userId) => `askAdvisorSession:${userId || 'me'}`;

const ChatIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const statusLabel = {
  feasible: 'Reachable',
  needs_more_terms: 'Needs more terms',
  infeasible: 'Not reachable',
  already_on_track: 'Already on track',
  no_current_courses: 'No current courses',
};

const formatGrade = (row) => (row.targetGrade === null ? 'Any pass' : `${row.targetGrade.toFixed(1)}${row.letter ? ` (${row.letter})` : ''}`);

export function PlanTable({ plan }) {
  return (
    <div className="chat-plan" aria-label="GPA plan">
      <p className="chat-plan-summary">
        <strong>{statusLabel[plan.status] || plan.status}</strong>
        {' · '}Target {plan.targetGpa}
        {' · '}Projected {plan.projectedGpa}
        {plan.termsUsed > 1 ? ` · over ${plan.termsUsed} terms` : ' · this term'}
      </p>
      <table className="chat-plan-table">
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Hours</th>
            <th scope="col">Target grade</th>
            <th scope="col">Your cap</th>
          </tr>
        </thead>
        <tbody>
          {plan.rows.map((row) => (
            <tr key={row.code}>
              <th scope="row" title={row.name}>{row.code}</th>
              <td>{row.creditHours}</td>
              <td>{formatGrade(row)}</td>
              <td>{row.cap === null ? '—' : `🔒 ${row.cap.toFixed(1)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.warnings?.length > 0 && (
        <ul className="chat-plan-warnings">
          {plan.warnings.map((warning) => (
            <li key={warning}>
              <span aria-hidden="true">⚠ </span>
              {warning}
            </li>
          ))}
        </ul>
      )}
      <details className="chat-plan-assumptions">
        <summary>Assumptions (estimate, not a guarantee)</summary>
        <ul>
          {plan.assumptions.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </details>
    </div>
  );
}

export default function ChatWidget({ userId, canAskAdvisor = true }) {
  // A modal dialog makes the rest of the document inert. Keep the same chat
  // instance inside the active dialog so a multi-step conversation can continue.
  const [host] = useState(() => document.createElement('div'));
  useEffect(() => {
    const attach = () => {
      const active = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
      const target = active || document.body;
      if (host.parentNode !== target) target.appendChild(host);
    };
    attach();
    const observer = new MutationObserver(attach);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return () => { observer.disconnect(); host.remove(); };
  }, [host]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(canAskAdvisor ? 'advisor' : 'assistant');
  const advisorMode = canAskAdvisor && mode === 'advisor';
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sessionId, setSessionId] = useState(() => window.sessionStorage.getItem(storageKey(userId)));
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const restoredRef = useRef(false);

  useEffect(() => {
    if (!open || !advisorMode) return;
    getChatStatus().then(setStatus).catch(() => setStatus({ available: false, mode: 'fallback' }));
    inputRef.current?.focus();

    // Restore a stored conversation only on the first open, never after a new reply sets the id.
    if (restoredRef.current) return;
    restoredRef.current = true;
    if (!sessionId) return;
    getChatSession(sessionId)
      .then((data) => setMessages(data.messages.map((m) => ({ role: m.role, content: m.content }))))
      .catch(() => {
        window.sessionStorage.removeItem(storageKey(userId));
        setSessionId(null);
      });
  }, [open, advisorMode, sessionId, userId]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, sending]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const send = useCallback(
    async (text) => {
      const message = text.trim();
      if (!message || sending) return;
      setError('');
      setInput('');
      setMessages((current) => [...current, { role: 'user', content: message }]);
      setSending(true);
      try {
        const data = await sendChatMessage(message, sessionId);
        if (data.sessionId !== sessionId) {
          setSessionId(data.sessionId);
          window.sessionStorage.setItem(storageKey(userId), data.sessionId);
        }
        setMessages((current) => [
          ...current,
          { role: 'assistant', content: data.reply, plan: data.plan, links: data.links, mode: data.mode },
        ]);
      } catch (err) {
        setError(err.response?.data?.message || 'The advisor assistant is not reachable right now. Please try again.');
      } finally {
        setSending(false);
        inputRef.current?.focus();
      }
    },
    [sending, sessionId, userId],
  );

  const resetChat = async () => {
    setConfirmReset(false);
    if (sessionId) {
      try {
        await deleteChatSession(sessionId);
      } catch {
        // The session may have expired already; start fresh either way.
      }
    }
    window.sessionStorage.removeItem(storageKey(userId));
    setSessionId(null);
    setMessages([]);
    setError('');
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send(input);
    }
  };

  const basicMode = status && !status.available;

  return createPortal(
    <div className="chat-widget">
      {open && (
        <section className="chat-panel" role="dialog" aria-label={advisorMode ? 'Ask the Advisor chat' : 'Website assistant'} aria-modal="false">
          <header className="chat-panel-header">
            <div className="chat-panel-heading">
              <div className="chat-brand-line">
                <p className="chat-eyebrow">Nazamly assistant</p>
                <h2 className="chat-panel-title">{advisorMode ? 'Ask the Advisor' : 'Do it for me'}</h2>
              </div>
              <p className="chat-panel-subtitle">
                {advisorMode
                  ? 'Academic guidance grounded in your records.'
                  : 'Pages and tasks, with you in control.'}
              </p>
              {canAskAdvisor && (
                <div className="chat-modes" role="tablist" aria-label="Chat mode">
                  <button type="button" role="tab" aria-selected={advisorMode} className={`chat-mode ${advisorMode ? 'is-active' : ''}`} onClick={() => setMode('advisor')}>Ask the Advisor</button>
                  <button type="button" role="tab" aria-selected={!advisorMode} className={`chat-mode ${!advisorMode ? 'is-active' : ''}`} onClick={() => setMode('assistant')}>Do it for me</button>
                </div>
              )}
              {advisorMode && (
                <p className={`chat-status ${basicMode ? 'is-basic' : 'is-ai'}`}>
                  <span aria-hidden="true">{status === null ? '…' : basicMode ? '◐' : '●'}</span>{' '}
                  {status === null ? 'Checking assistant…' : basicMode ? 'AI offline: basic answers' : 'AI assistant on'}
                </p>
              )}
            </div>
            <div className="chat-panel-actions">
              {advisorMode && messages.length > 0 && !confirmReset && (
                <button type="button" className="chat-text-button" onClick={() => setConfirmReset(true)}>
                  New chat
                </button>
              )}
              <button type="button" className="chat-icon-button" onClick={() => setOpen(false)} aria-label="Close chat">
                <CloseIcon />
              </button>
            </div>
          </header>

          {!advisorMode && <AssistantPanel />}

          {advisorMode && confirmReset && (
            <div className="chat-confirm" role="alertdialog" aria-label="Clear conversation">
              <span>Clear this conversation and your GPA caps?</span>
              <button type="button" className="chat-text-button is-danger" onClick={resetChat}>Clear</button>
              <button type="button" className="chat-text-button" onClick={() => setConfirmReset(false)}>Keep</button>
            </div>
          )}

          {advisorMode && (<>
          <div className={`chat-log${messages.length === 0 ? ' chat-log-empty' : ''}`} ref={logRef} aria-live="polite">
            {messages.length === 0 && (
              <div className="chat-empty advisor-empty">
                <div className="assistant-visual advisor-visual">
                  <span className="assistant-orbit assistant-orbit-one" />
                  <span className="assistant-orbit assistant-orbit-two" />
                  <ChatSignal />
                </div>
                <p className="chat-eyebrow">A clearer path through your studies</p>
                <h3>What would you like to work through?</h3>
                <p>Ask about courses, eligibility, or the grades you need for your GPA goal.</p>
                <p className="chat-prompt-label">A few ways to start</p>
                <div className="chat-starters">
                  {STARTER_QUESTIONS.map((question) => (
                    <button key={question} type="button" className="chat-starter" onClick={() => send(question)}>
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`chat-message is-${message.role}`}>
                <span className="sr-only">{message.role === 'user' ? 'You said:' : 'Advisor said:'}</span>
                <div className="chat-bubble">
                  {message.content.split('\n\n').map((paragraph, i) => <p key={i}>{paragraph}</p>)}
                </div>
                {message.plan && <PlanTable plan={message.plan} />}
                {message.links?.length > 0 && (
                  <div className="chat-links">
                    {message.links.map((link) => (
                      <Link key={link.to} to={link.to} className="chat-link" onClick={() => setOpen(false)}>
                        {link.label} →
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="chat-message is-assistant">
                <div className="chat-bubble chat-typing" role="status">
                  <span className="sr-only">Advisor is typing</span>
                  <span className="chat-dot" aria-hidden="true" />
                  <span className="chat-dot" aria-hidden="true" />
                  <span className="chat-dot" aria-hidden="true" />
                </div>
              </div>
            )}

            {error && (
              <p className="chat-error" role="alert">
                <span aria-hidden="true">⚠ </span>
                {error}
              </p>
            )}
          </div>

          <form
            className="chat-input-row"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <label htmlFor="chat-input" className="sr-only">Your question</label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={MAX_LENGTH}
              placeholder="Ask about your courses or GPA…"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              disabled={sending}
            />
            <button type="submit" className="chat-send" disabled={sending || !input.trim()}>
              Send
            </button>
          </form>
          <p className="chat-footnote">Answers come from your records. GPA plans are estimates, not guarantees.</p>
          </>)}
        </section>
      )}

      <button
        type="button"
        className="chat-launcher"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? `Close ${canAskAdvisor ? 'Ask the Advisor' : 'Assistant'}` : `Open ${canAskAdvisor ? 'Ask the Advisor' : 'Assistant'}`}
      >
        <ChatIcon />
        <span>{canAskAdvisor ? 'Ask the Advisor' : 'Assistant'}</span>
      </button>
    </div>, host,
  );
}
