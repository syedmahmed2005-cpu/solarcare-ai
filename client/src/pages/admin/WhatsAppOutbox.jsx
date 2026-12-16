// Admin interface WhatsApp Outbox (/admin/whatsapp-outbox): every WhatsApp message n8n logged —
// dry-run, skipped, sent or failed — with recipient (masked number), event, text, media, mode and
// status. Filters by event, status and mode; click a row to read the full message.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ExternalLink, MessageSquare, Search } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

const STATUS_TONE = { sent: 'green', queued: 'sky', skipped: 'gray', failed: 'red' };
const MODE_TONE = { 'dry-run': 'orange', live: 'green' };
const EVENT_LABELS = {
  order_created: 'Order created', payment_submitted: 'Payment submitted', payment_verified: 'Payment verified',
  payment_rejected: 'Payment rejected', order_scheduled: 'Installation scheduled', job_started: 'Job started',
  job_completed: 'Job completed', ticket_created: 'Support ticket created', ticket_updated: 'Support ticket updated',
};
const readableEvent = (event = '') => EVENT_LABELS[event] || event.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());

// One message row; clicking it shows the full text and details.
function MessageRow({ m }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="card p-0">
      <button type="button" className="flex w-full flex-col gap-2 p-4 text-left sm:flex-row sm:items-start sm:justify-between" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white">{m.recipientName || 'Unknown recipient'}</span>
            <span className="text-sm text-mist-400">{m.to}</span>
            <Badge>{readableEvent(m.event)}</Badge>
          </div>
          <p className={`mt-1 text-sm text-mist-300 ${open ? 'whitespace-pre-line' : 'truncate'}`}>{m.text || '(no text)'}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <span className="text-xs text-mist-500">{formatDateTime(m.createdAt)}</span>
          <span className="flex gap-1.5">
            <Badge tone={MODE_TONE[m.mode]}>{m.mode === 'dry-run' ? 'Test mode' : m.mode === 'live' ? 'Live mode' : 'Mode —'}</Badge>
            <Badge tone={STATUS_TONE[m.status]}>{m.status ? m.status.replace(/^./, (letter) => letter.toUpperCase()) : 'Status —'}</Badge>
          </span>
        </div>
      </button>
      {open && (
        <dl className="grid gap-x-6 gap-y-1.5 border-t border-white/8 px-4 py-3 text-sm sm:grid-cols-2">
          {m.mediaUrl && (
            <div className="sm:col-span-2">
              <dt className="inline text-mist-400">Media: </dt>
              <dd className="inline">
                <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="sc-tap inline-flex items-center gap-1 text-leaf-fg hover:underline">
                  Open attachment <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
          )}
          {m.error && (
            <div className="sm:col-span-2">
              <dt className="inline text-mist-400">{m.status === 'skipped' ? 'Reason: ' : 'Error: '}</dt>
              <dd className="inline text-danger-fg">{m.error}</dd>
            </div>
          )}
          <div>
            <dt className="inline text-mist-400">Workflow: </dt>
            <dd className="inline text-mist-100">{m.sourceWorkflow || '—'}</dd>
          </div>
          <div>
            <dt className="inline text-mist-400">Recipient role: </dt>
            <dd className="inline text-mist-100">{m.recipientRole || '—'}</dd>
          </div>
          {m.providerId && (
            <div className="sm:col-span-2">
              <dt className="inline text-mist-400">WAHA message id: </dt>
              <dd className="inline break-all text-mist-100">{m.providerId}</dd>
            </div>
          )}
        </dl>
      )}
    </li>
  );
}

// Filters and the message list.
export default function AdminWhatsAppOutbox() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const query = params.toString();
  const { data, error, loading, reload } = useApiData(`/admin/whatsapp/outbox${query ? `?${query}` : ''}`);

  // Sets or clears one filter in the URL.
  const setFilter = (name, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  };

  const c = data?.counts;
  return (
    <div>
      <PageHeader
        label="WhatsApp"
        title="WhatsApp Outbox"
        subtitle="Every WhatsApp message n8n handled. In dry-run mode nothing is sent to a phone; messages are only logged here."
      />

      {c && (
        <div className="mb-5 flex flex-wrap gap-2 text-sm">
          <Badge tone="orange">{c.mode['dry-run'] || 0} dry-run</Badge>
          <Badge tone="green">{c.mode.live || 0} live</Badge>
          <Badge tone="green">{c.status.sent || 0} sent</Badge>
          <Badge tone="gray">{c.status.skipped || 0} skipped</Badge>
          <Badge tone="red">{c.status.failed || 0} failed</Badge>
          <span className="text-mist-500">· daily cap {data.dailyCap} per mode · {data.allowlistSize ? `${data.allowlistSize} number${data.allowlistSize === 1 ? '' : 's'} on the live allowlist` : 'no allowlist (live mode may message every real number)'}</span>
        </div>
      )}

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
        <select className="input w-52" value={params.get('event') || ''} onChange={(e) => setFilter('event', e.target.value)} aria-label="Event">
          <option value="">All events</option>
          {(data?.events || []).map((ev) => (
            <option key={ev} value={ev}>{readableEvent(ev)}</option>
          ))}
        </select>
        <select className="input w-40" value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          <option value="sent">Sent</option>
          <option value="queued">Queued</option>
          <option value="skipped">Skipped</option>
          <option value="failed">Failed</option>
        </select>
        <select className="input w-40" value={params.get('mode') || ''} onChange={(e) => setFilter('mode', e.target.value)} aria-label="Mode">
          <option value="">Any mode</option>
          <option value="dry-run">Dry-run</option>
          <option value="live">Live</option>
        </select>
        <form onSubmit={(e) => { e.preventDefault(); setFilter('q', q.trim()); }} className="flex min-w-56 flex-1 gap-2">
          <input className="input" placeholder="Name, number or text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <button className="btn-ghost px-3" aria-label="Search"><Search className="h-4 w-4" /></button>
        </form>
      </div>

      {loading && !data && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.messages.length === 0 && (
        <EmptyState icon={MessageSquare} title="No WhatsApp messages yet" text="Messages appear here as soon as an n8n workflow sends (or dry-runs) one." />
      )}
      <ul className="space-y-3">
        {data?.messages.map((m) => (
          <MessageRow key={m._id} m={m} />
        ))}
      </ul>
    </div>
  );
}
