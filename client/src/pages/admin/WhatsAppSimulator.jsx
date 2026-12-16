// Admin interface WhatsApp Simulator (/admin/whatsapp-simulator): sends a WAHA-shaped incoming
// message (text, menu choices and commands, a location pin, STOP / START) from a customer or any
// number to the n8n "WhatsApp Inbound" webhook, so the whole real path runs without a phone, then
// shows the bot's replies, every WhatsApp outbox entry and email it caused (dry-run), how the
// backend handled it and the conversation state (flow, step, answers).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Ban, Bot, MapPin, MessageSquare, Play, Send, Smartphone } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { Alert, Badge, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

const STATUS_TONE = { sent: 'green', queued: 'sky', skipped: 'gray', failed: 'red' };

// What the backend did with the message (ChatSession.recentInbound.handled).
const HANDLED_LABELS = {
  guest_bot: 'Bot answer for a guest (no customer data)',
  bot: 'Bot answer for the customer',
  escalated: 'Escalated to a support ticket',
  opt_out: 'STOP: WhatsApp messages turned off',
  opt_in: 'START: WhatsApp messages turned on again',
  opted_out: 'Ignored: this number sent STOP',
  location_forwarded: 'Location pin forwarded to the technician',
  location_not_needed: 'Location received, no visit waiting for it',
  visit_confirmed: 'Visit confirmed',
  visit_change_requested: 'Visit change requested',
  media: 'Media without text',
  rate_limited: 'Rate limited (over 20 messages in an hour)',
  duplicate: 'Duplicate message id (ignored)',
  menu: 'Main menu shown',
  wallet_blocked: 'Unpaid balance: no normal ticket, reason explained to the customer',
  unknown_number: 'Ignored: not a Pakistani mobile number',
  booking_started: 'Technician booking started',
  booking_done: 'Technician booking finished',
  rating_saved: 'Rating saved, review asked',
  rating_invalid: 'Rating must be 1 to 5',
  rating_done: 'Rating finished',
  menu_link: 'Menu choice answered with a website link',
  assistant_mode: 'AI assistant mode opened (menu option 3)',
  flow_step: 'Answer accepted, next step asked',
  flow_invalid: 'Answer not valid for this step',
  flow_back: 'Back to the previous step',
  flow_cancelled: 'Flow cancelled, menu shown',
  flow_restarted: 'Flow started again',
  flow_expired: 'Unfinished flow closed after 24 hours',
};

// Names of the conversation flows for the state panel.
const FLOW_LABELS = { menu: 'Main menu', assistant: 'AI assistant', booking: 'Book a technician', rating: 'Rating' };

// Where the conversation is after the last message: language, flow, step and the answers so far.
function StatePanel({ state }) {
  const flow = state?.flow;
  const answers = Object.entries(flow?.answers || {});
  return (
    <div className="rounded-xl border border-white/8 bg-navy-900 p-3">
      <p className="mb-2 text-sm font-semibold text-white">Conversation state</p>
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="text-mist-500">Language</dt><dd className="text-mist-100">{state?.language || '—'}</dd>
        <dt className="text-mist-500">Flow</dt><dd className="text-mist-100">{flow ? FLOW_LABELS[flow.name] || flow.name : 'None (assistant answers)'}</dd>
        {flow && <><dt className="text-mist-500">Step</dt><dd className="text-mist-100">{flow.step} <span className="text-mist-500">· expects {flow.expects}</span></dd></>}
        {flow && <><dt className="text-mist-500">Updated</dt><dd className="text-mist-100">{formatDateTime(flow.updatedAt)}</dd></>}
        {answers.map(([key, value]) => (
          <div key={key} className="contents"><dt className="text-mist-500">{key}</dt><dd className="break-words text-mist-100">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></div>
        ))}
      </dl>
    </div>
  );
}

// Johar Town, Lahore: default pin for location tests.
const DEFAULT_PIN = { latitude: '31.4697', longitude: '74.2728', name: 'Home', address: 'Johar Town, Lahore' };
const POLL_EVERY_MS = 2000;
const POLL_MAX_MS = 45000;
const KEEP_POLLING_AFTER_REPLY_MS = 10000; // events such as the support alert arrive a few seconds later

// One chat bubble in the phone view.
function Bubble({ item }) {
  if (item.side === 'note') {
    return <p className="mx-auto max-w-[90%] rounded-lg bg-white/5 px-3 py-1.5 text-center text-xs text-mist-400">{item.text}</p>;
  }
  const mine = item.side === 'me';
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${mine ? 'rounded-br-sm bg-leaf-500/15 text-white ring-1 ring-leaf-500/25' : 'rounded-bl-sm bg-navy-800 text-mist-100 ring-1 ring-white/8'}`}>
        <p className="whitespace-pre-line break-words">{item.text}</p>
        <p className="mt-1 text-right text-[10px] text-mist-500">{formatDateTime(item.at)}{item.status && item.status !== 'sent' ? ` · ${item.status}` : ''}</p>
      </div>
    </div>
  );
}

// Outbox entry of the last simulated message (bot replies, technician forward, alerts from other workflows).
function OutboxEntry({ m }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-white/8 bg-navy-900 p-3">
      <button type="button" className="w-full text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-white">{m.recipientName || (m.toSender ? 'Sender' : 'Unknown')}</span>
          {m.recipientRole && <span className="text-xs text-mist-500">{m.recipientRole}</span>}
          <span className="text-xs text-mist-400">{m.to}</span>
          <Badge>{m.event}</Badge>
          <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>
          <Badge tone="orange">{m.mode}</Badge>
        </div>
        <p className={`mt-1.5 text-sm text-mist-300 ${open ? 'whitespace-pre-line' : 'line-clamp-2'}`}>{m.text || '(no text)'}</p>
        <p className="mt-1 text-xs text-mist-500">{m.sourceWorkflow || '—'}{m.error ? ` · ${m.error}` : ''}</p>
      </button>
    </li>
  );
}

// Sender picker, phone view with composer and quick actions, and the result of the last message.
export default function AdminWhatsAppSimulator() {
  const { data: options, error: optionsError, loading, reload } = useApiData('/admin/whatsapp/simulator');
  const [senderMode, setSenderMode] = useState('customer');
  const [customerId, setCustomerId] = useState('');
  const [phone, setPhone] = useState('');
  const [lid, setLid] = useState('');
  const [text, setText] = useState('');
  const [pin, setPin] = useState(DEFAULT_PIN);
  const [showPin, setShowPin] = useState(false);
  const [thread, setThread] = useState([]);
  const [result, setResult] = useState(null);
  const [sending, setSending] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef(null);
  const threadEnd = useRef(null);

  const senderKey = { customer: customerId, number: phone.trim(), lid: lid.trim() }[senderMode];
  const customer = options?.customers.find((c) => String(c.id) === customerId);

  // A new sender starts an empty thread.
  useEffect(() => {
    setThread([]);
    setResult(null);
  }, [senderMode, customerId]);

  useEffect(() => () => clearTimeout(pollRef.current), []);
  // Keeps the newest bubble in view (block body: scrollIntoView may return a Promise, not a clean-up).
  useEffect(() => {
    threadEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [thread]);

  // Adds the outbox entries of a poll to the thread (once each): replies to the sender as bot bubbles,
  // messages to others (technician, support, admin) as notes.
  const mergeOutbox = (outbox) => {
    setThread((current) => {
      const seen = new Set(current.map((t) => t.id));
      const added = outbox
        .filter((m) => !seen.has(m._id))
        .map((m) => (m.toSender
          ? { id: m._id, side: 'bot', text: m.text, at: m.createdAt, status: m.status }
          : { id: m._id, side: 'note', text: `→ ${m.recipientName || m.to} (${m.recipientRole || 'other'}): ${m.event}, ${m.status}`, at: m.createdAt }));
      return added.length ? [...current, ...added] : current;
    });
  };

  // Polls the result of one simulated message until it settles or the time is up.
  const poll = (messageId, sentAt, startedAt, firstReplyAt = null) => {
    pollRef.current = setTimeout(async () => {
      try {
        const res = await api(`/admin/whatsapp/simulate/${encodeURIComponent(messageId)}?since=${encodeURIComponent(sentAt)}`);
        setResult((r) => ({ ...r, ...res }));
        mergeOutbox(res.outbox);
        const replied = res.outbox.some((m) => m.toSender) || ['duplicate', 'opted_out', 'rate_limited'].includes(res.handled);
        const replyAt = firstReplyAt || (replied ? Date.now() : null);
        const done = Date.now() - startedAt > POLL_MAX_MS || (replyAt && Date.now() - replyAt > KEEP_POLLING_AFTER_REPLY_MS);
        if (done) setPolling(false);
        else poll(messageId, sentAt, startedAt, replyAt);
      } catch (err) {
        setError(err.message);
        setPolling(false);
      }
    }, POLL_EVERY_MS);
  };

  // Sends one simulated message (text or location pin) through n8n.
  const send = async (message) => {
    if (!senderKey) {
      setError({ customer: 'Choose a customer first.', number: 'Enter a mobile number first.', lid: 'Enter a WhatsApp private id first.' }[senderMode]);
      return;
    }
    setError('');
    setSending(true);
    clearTimeout(pollRef.current);
    try {
      const body = { ...{ customer: { customerId }, number: { phone: phone.trim() }, lid: { lid: lid.trim() } }[senderMode], ...message };
      const res = await api('/admin/whatsapp/simulate', { method: 'POST', body });
      const shown = message.type === 'location' ? `📍 Location pin ${message.latitude}, ${message.longitude}${message.address ? ` (${message.address})` : ''}` : message.text;
      setThread((t) => [...t, { id: res.messageId, side: 'me', text: shown, at: res.sentAt }]);
      setResult({ messageId: res.messageId, sentAt: res.sentAt, to: res.to, received: false, outbox: [], emails: [] });
      if (message.type !== 'location') setText('');
      setPolling(true);
      poll(res.messageId, res.sentAt, Date.now());
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const sendText = (value) => value.trim() && send({ type: 'text', text: value.trim() });
  const busy = sending || polling;

  if (loading && !options) return <LoadingState />;
  if (optionsError) return <ErrorState error={optionsError} onRetry={reload} />;

  return (
    <div>
      <PageHeader
        label="WhatsApp"
        title="WhatsApp Simulator"
        subtitle="Send a message as a customer or any number. It goes through the real path (n8n WhatsApp Inbound → bot → Send WhatsApp); in dry-run nothing reaches a phone."
        actions={<Link to="/admin/whatsapp-outbox" className="btn-ghost">Open Outbox</Link>}
      />
      {!options.n8nConfigured && <Alert type="error" className="mb-4">N8N_WEBHOOK_BASE is not set on the server, so messages cannot reach n8n.</Alert>}
      {error && <Alert type="error" className="mb-4">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* Sender + phone */}
        <div className="space-y-4">
          <div className="card space-y-3 p-4">
            <p className="label-caps">Sender</p>
            <div className="flex gap-2" role="radiogroup" aria-label="Sender type">
              {[['customer', 'Customer'], ['number', 'Any number'], ['lid', 'Private ID']].map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={senderMode === value} onClick={() => setSenderMode(value)}
                  className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${senderMode === value ? 'bg-leaf-500/15 text-leaf-fg ring-leaf-500/30' : 'text-mist-300 ring-white/10 hover:bg-white/5'}`}>
                  {label}
                </button>
              ))}
            </div>
            {senderMode === 'lid' && (
              <input className="input" placeholder="123456789012345@lid" value={lid}
                onChange={(e) => setLid(e.target.value)} onBlur={() => { setThread([]); setResult(null); }} aria-label="WhatsApp private ID" />
            )}
            {senderMode === 'customer' && (
              <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Customer">
                <option value="">Choose a customer…</option>
                {options.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · {c.phone}{c.optedOut ? ' · opted out' : ''}</option>
                ))}
              </select>
            )}
            {senderMode === 'number' && (
              <input className="input" placeholder="03XX XXXXXXX or 923XXXXXXXXX" value={phone} inputMode="tel"
                onChange={(e) => setPhone(e.target.value)} onBlur={() => { setThread([]); setResult(null); }} aria-label="Mobile number" />
            )}
            <p className="text-xs text-mist-500">
              {{
                customer: 'The bot identifies the customer by this number and can use their orders, warranty and tickets.',
                number: 'An unknown number is a guest: general answers from the knowledge base and an invitation to register.',
                lid: 'WhatsApp often shows a sender as a private ID (@lid). n8n looks up the phone number in WAHA first, so use an ID of someone who has messaged the SolarCare number.',
              }[senderMode]}
            </p>
          </div>

          <div className="card overflow-hidden p-0">
            <div className="flex items-center gap-3 border-b border-white/8 px-4 py-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-leaf-500 to-leaf-600 text-ink"><Bot className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="font-semibold text-white">SolarCare WhatsApp</p>
                <p className="truncate text-xs text-mist-400">{senderMode === 'customer' ? (customer ? `Chatting as ${customer.name}` : 'Choose a sender') : senderKey ? `Chatting as ${senderKey}` : 'Enter a sender'}</p>
              </div>
              {polling && <span className="ml-auto text-xs text-solar-fg">waiting for n8n…</span>}
            </div>
            <div className="h-[26rem] space-y-2.5 overflow-y-auto bg-navy-950 px-3 py-4" aria-live="polite">
              {thread.length === 0 && (
                <div className="grid h-full place-items-center text-center text-sm text-mist-500">
                  <div><Smartphone className="mx-auto mb-2 h-8 w-8" />Messages you send appear here with the bot's replies.</div>
                </div>
              )}
              {thread.map((item) => <Bubble key={item.id} item={item} />)}
              <div ref={threadEnd} />
            </div>

            <div className="space-y-2 border-t border-white/8 p-3">
              <div className="flex flex-wrap gap-1.5">
                {['menu', '1', '2', '3', 'back', 'cancel', 'agent'].map((word) => (
                  <button key={word} type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => sendText(word)}>{word}</button>
                ))}
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => setShowPin(!showPin)} aria-expanded={showPin}><MapPin className="h-3.5 w-3.5" /> Location</button>
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => sendText('STOP')}><Ban className="h-3.5 w-3.5" /> STOP</button>
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => sendText('START')}><Play className="h-3.5 w-3.5" /> START</button>
              </div>
              {showPin && (
                <form className="grid grid-cols-2 gap-2 rounded-xl bg-white/5 p-2.5" onSubmit={(e) => { e.preventDefault(); send({ type: 'location', ...pin }); setShowPin(false); }}>
                  <input className="input" value={pin.latitude} onChange={(e) => setPin({ ...pin, latitude: e.target.value })} aria-label="Latitude" placeholder="Latitude" required />
                  <input className="input" value={pin.longitude} onChange={(e) => setPin({ ...pin, longitude: e.target.value })} aria-label="Longitude" placeholder="Longitude" required />
                  <input className="input col-span-2" value={pin.address} onChange={(e) => setPin({ ...pin, address: e.target.value })} aria-label="Place description" placeholder="Place (optional)" />
                  <button className="btn-primary col-span-2" disabled={busy}><MapPin className="h-4 w-4" /> Send location pin</button>
                </form>
              )}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); sendText(text); }}>
                <input className="input" placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Message" />
                <button className="btn-primary px-3" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
              </form>
            </div>
          </div>
        </div>

        {/* Result of the last message */}
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="label-caps">Last message</p>
            {result?.messageId && <span className="break-all text-xs text-mist-500">{result.messageId}</span>}
          </div>
          {!result && <p className="text-sm text-mist-400">Send a message to see how the backend handled it and every WhatsApp message and email it caused.</p>}
          {result && (
            <>
              <ol className="space-y-1.5 text-sm">
                <li className="text-leaf-fg">✓ Posted to n8n <span className="text-mist-500">(/webhook/waha-inbound, WAHA "message" event)</span></li>
                <li className={result.received ? 'text-leaf-fg' : 'text-mist-400'}>
                  {result.received ? '✓' : '…'} Received by the backend{result.handled ? `: ${HANDLED_LABELS[result.handled] || result.handled}` : ''}
                </li>
                <li className={result.outbox.length ? 'text-leaf-fg' : 'text-mist-400'}>
                  {result.outbox.length ? '✓' : '…'} {result.outbox.length} WhatsApp outbox entr{result.outbox.length === 1 ? 'y' : 'ies'}, {result.emails.length} email{result.emails.length === 1 ? '' : 's'}
                </li>
              </ol>
              {result.received && <StatePanel state={result.state} />}
              {result.ticketId && (
                <p className="text-sm text-mist-300">Ticket of this chat: <Link to={`/admin/tickets/${result.ticketId}`} className="sc-tap font-semibold text-leaf-fg hover:underline">{result.ticketId}</Link></p>
              )}
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white"><MessageSquare className="h-4 w-4" /> WhatsApp outbox (since this message)</p>
                {result.outbox.length === 0 ? <p className="text-sm text-mist-500">{polling ? 'Waiting…' : 'None.'}</p> : (
                  <ul className="space-y-2">{result.outbox.map((m) => <OutboxEntry key={m._id} m={m} />)}</ul>
                )}
              </div>
              {result.emails.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-white">Emails</p>
                  <ul className="space-y-1 text-sm text-mist-300">
                    {result.emails.map((m) => (
                      <li key={m._id} className="flex flex-wrap items-center gap-2"><Badge>{m.type}</Badge> {m.to} <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge></li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
