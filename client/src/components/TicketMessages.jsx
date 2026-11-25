// Ticket conversation (customer and admin ticket pages): messages from the customer, support,
// the technician and the system, with a reply form. `onSend(text)` posts the reply.
import { useState } from 'react';
import { Send } from 'lucide-react';
import { Alert } from './ui.jsx';
import { formatDateTime } from '../lib/format.js';

const AUTHOR = { customer: 'Customer', admin: 'SolarCare support', technician: 'Technician', system: 'SolarCare' };

// Message list and (unless closed) a reply box.
export default function TicketMessages({ messages = [], viewer, canReply, onSend, placeholder }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Sends the reply and clears the box.
  async function send(e) {
    e.preventDefault();
    if (text.trim().length < 2) return setError('Write a reply first');
    setBusy(true);
    setError('');
    try {
      await onSend(text);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <ul className="space-y-3">
        {messages.map((m, i) => {
          const mine = m.from === viewer;
          const system = m.from === 'system';
          return (
            <li
              key={i}
              className={`rounded-xl p-3 text-sm ${system ? 'bg-solar-500/8 ring-1 ring-solar-500/25' : mine ? 'ml-8 bg-leaf-500/10 ring-1 ring-leaf-500/25' : 'mr-8 bg-white/5 ring-1 ring-white/10'}`}
            >
              <p className="whitespace-pre-line text-mist-100">{m.text}</p>
              <p className="mt-1 text-xs text-mist-500">
                {m.by?.name && !system ? m.by.name : AUTHOR[m.from]} · {formatDateTime(m.at)}
              </p>
            </li>
          );
        })}
      </ul>
      {canReply && (
        <form onSubmit={send} className="mt-4 space-y-2">
          {error && <Alert type="error">{error}</Alert>}
          <textarea className="input" rows={3} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply" />
          <button className="btn-primary" disabled={busy}>
            <Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Send reply'}
          </button>
        </form>
      )}
    </div>
  );
}
