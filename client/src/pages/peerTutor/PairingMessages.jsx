import { useCallback, useEffect, useState } from 'react';
import { peerTutorApi } from '../../services/peerTutorService';
import { formatDateTime } from './peerTutorHooks';

/** Message thread of one pairing. Students can write; advisors read only. */
export default function PairingMessages({ pairingId, canWrite }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setMessages((await peerTutorApi.messages(pairingId)).items);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [pairingId]);

  useEffect(() => { load(); }, [load]);

  const send = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    try {
      await peerTutorApi.sendMessage(pairingId, text.trim());
      setText('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="pt-section">
      <p className="pt-note" role="note">Your advisor can read every message in this conversation.</p>
      <div className="pt-messages" aria-live="polite">
        {messages.map((m) => (
          <div key={m._id} className="pt-message">
            <strong>{m.sender?.fullName || 'Student'} · {formatDateTime(m.createdAt)}</strong>
            {m.text}
          </div>
        ))}
        {messages.length === 0 && <p className="pt-muted">No messages yet.</p>}
      </div>
      {error && <p className="pt-error" role="alert">{error}</p>}
      {canWrite && (
        <form className="pt-row" onSubmit={send}>
          <label htmlFor={`pt-msg-${pairingId}`} className="visually-hidden">Message</label>
          <input id={`pt-msg-${pairingId}`} className="form-control" value={text} maxLength={2000}
            onChange={(e) => setText(e.target.value)} placeholder="Write a message" style={{ flex: 1 }} />
          <button type="submit" className="btn-primary btn-sm">Send</button>
        </form>
      )}
    </div>
  );
}
