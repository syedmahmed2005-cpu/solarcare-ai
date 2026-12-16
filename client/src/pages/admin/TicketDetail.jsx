// Admin interface ticket detail (/admin/tickets/:ticketId): complaint with AI classification,
// customer, warranty, conversation (reply), status changes, and booking or moving a service visit
// with the scheduling engine (skills matched to the complaint category). Safety tickets are
// booked automatically; the admin can still change the visit.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { CalendarPlus, ShieldAlert, ShieldCheck, ShieldX, Sparkles } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDateTime, formatPhone, fromPkInputValue, toPkInputValue, pkDateString, TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS } from '../../lib/format.js';
import { Alert, Badge, BackLink, ErrorState, InfoRow, JobStatusBadge, LoadingState, PageHeader, TicketStatusBadge } from '../../components/ui.jsx';
import TicketTimeline from '../../components/TicketTimeline.jsx';
import TicketMessages from '../../components/TicketMessages.jsx';

// Buttons to move the ticket on (resolving asks for a note for the customer).
function StatusPanel({ ticketId, allowed, onChanged }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  // Sends the status change.
  async function change(status) {
    if (status === 'resolved' && note.trim().length < 5) return setError('Write what was done (at least 5 characters) before resolving.');
    setBusy(status);
    setError('');
    try {
      await api(`/admin/tickets/${ticketId}/status`, { method: 'PATCH', body: { status, ...(note.trim() ? { note: note.trim() } : {}) } });
      setNote('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  if (!allowed.length) return null;
  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Change status</h2>
      {error && <Alert type="error">{error}</Alert>}
      <textarea className="input" rows={2} placeholder="Note (required to resolve; shown to the customer)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Status note" />
      <div className="flex flex-wrap gap-2">
        {allowed.map((s) => (
          <button key={s} className={s === 'resolved' ? 'btn-primary' : 'btn-ghost'} onClick={() => change(s)} disabled={Boolean(busy)}>
            {busy === s ? 'Saving…' : `Mark ${TICKET_STATUS_LABELS[s].toLowerCase()}`}
          </button>
        ))}
      </div>
    </section>
  );
}

// Ranked technicians for the visit and a form to book one (or move the booked one).
function VisitPanel({ ticketId, onBooked, moving }) {
  const [date, setDate] = useState(pkDateString(1));
  const { data, error, loading, reload } = useApiData(`/admin/tickets/${ticketId}/visit-suggestions?date=${date}`);
  const [choice, setChoice] = useState(null);
  const [when, setWhen] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  // Picks a technician and fills in their earliest slot.
  const pick = (s) => {
    setChoice(s);
    setWhen(s.earliestSlot ? toPkInputValue(s.earliestSlot) : '');
    setMessage('');
  };

  // Books the visit.
  async function book(e) {
    e.preventDefault();
    if (!choice || !when) return setMessage('Choose a technician and a time');
    setBusy(true);
    setMessage('');
    try {
      await api(`/admin/tickets/${ticketId}/visit`, { method: 'POST', body: { technicianId: choice.technician._id, scheduledAt: fromPkInputValue(when), ...(notes.trim() ? { notes: notes.trim() } : {}) } });
      onBooked();
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarPlus className="h-5 w-5 text-solar-fg" /> {moving ? 'Move the visit' : 'Schedule a service visit'}</h2>
      <div className="flex flex-wrap items-center gap-2 text-sm text-mist-300">
        Preferred day
        <input type="date" className="input w-44" min={pkDateString(1)} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Preferred day" />
        {data?.skills && <span className="text-xs text-mist-500">Needs: {data.skills.required.join(', ')} · helps: {data.skills.preferred.join(', ')}</span>}
      </div>
      {loading && <LoadingState label="Ranking technicians…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <ul className="space-y-2">
          {data.suggestions.map((s) => (
            <li key={s.technician._id}>
              <button
                type="button"
                onClick={() => pick(s)}
                className={`w-full rounded-xl p-3 text-left ring-1 transition ${choice?.technician._id === s.technician._id ? 'bg-leaf-500/10 ring-leaf-500/50' : 'ring-white/10 hover:ring-white/25'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{s.technician.name}</span>
                  <span className="flex items-center gap-2">
                    {!s.eligible && <Badge tone="red">Not eligible</Badge>}
                    <Badge tone={s.score >= 70 ? 'green' : 'orange'}>Score {s.score}</Badge>
                  </span>
                </div>
                <p className="mt-1 text-xs text-mist-400">{s.earliestSlot ? `Earliest: ${formatDateTime(s.earliestSlot)}` : 'No free slot in 30 days'} · {s.reasons.join(' · ')}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
      {choice && (
        <form onSubmit={book} className="space-y-3 border-t border-white/8 pt-4">
          {message && <Alert type="error">{message}</Alert>}
          <label htmlFor="visit-when" className="field-label">Visit time with {choice.technician.name} (Pakistan time, {data?.durationHours} hours)</label>
          <input id="visit-when" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
          <textarea className="input" rows={2} placeholder="Notes for the technician (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Notes for the technician" />
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : moving ? 'Move visit and notify both' : 'Book visit and notify both'}</button>
        </form>
      )}
    </section>
  );
}

// Loads the ticket and shows all sections.
export default function AdminTicketDetail() {
  const { ticketId } = useParams();
  const { data, error, loading, reload } = useApiData(`/admin/tickets/${ticketId}`);
  const [movingVisit, setMovingVisit] = useState(false);
  const ticket = data?.ticket;

  // Posts an admin reply and reloads.
  async function reply(text) {
    await api(`/admin/tickets/${ticketId}/replies`, { method: 'POST', body: { text } });
    reload();
  }

  return (
    <div>
      <BackLink to="/admin/tickets">Tickets</BackLink>
      {loading && !ticket && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {ticket && (
        <>
          <PageHeader
            label="Ticket"
            title={`${ticket.ticketId} · ${TICKET_CATEGORY_LABELS[ticket.category]}`}
            subtitle={`${ticket.customer?.name} · ${ticket.order ? `order ${ticket.order.orderId}` : 'not a SolarCare installation'} · opened ${formatDateTime(ticket.createdAt)} · via ${ticket.source}`}
            actions={
              <div className="flex flex-wrap gap-2">
                {ticket.safetyRelated && <Badge tone="red">Safety</Badge>}
                {ticket.priority === 'high' && <Badge tone="orange">High priority</Badge>}
                {ticket.overdue && <Badge tone="orange">Overdue</Badge>}
                <TicketStatusBadge status={ticket.status} />
              </div>
            }
          />

          {ticket.safetyRelated && (
            <Alert type="error" className="mb-5">
              <p className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4" /> Safety-related{ticket.safetyReason ? `: ${ticket.safetyReason}` : ''}</p>
              <p className="mt-1">A technician visit is required before this ticket can be resolved. The customer was told: {data.safetyAdvice.join(' ')}</p>
            </Alert>
          )}

          <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Complaint</h2>
                <p className="mt-3 whitespace-pre-line text-sm text-mist-100">{ticket.description}</p>
                <div className="mt-4 rounded-xl bg-white/5 p-3 text-sm">
                  <p className="flex items-center gap-2 font-semibold text-white"><Sparkles className="h-4 w-4 text-solar-fg" /> {ticket.classifiedBy === 'gemini' ? 'Gemini classification' : 'Keyword rule (Gemini was unavailable)'}</p>
                  <p className="mt-1 text-mist-300">{ticket.aiSummary}</p>
                  {ticket.aiSuggestedCategory && ticket.aiSuggestedCategory !== ticket.category && (
                    <p className="mt-1 text-xs text-solar-fg">Suggested category: {TICKET_CATEGORY_LABELS[ticket.aiSuggestedCategory]}</p>
                  )}
                  {ticket.escalationReason && <p className="mt-1 text-xs text-mist-400">Bot escalation reason: {ticket.escalationReason}</p>}
                  {ticket.attemptedSteps?.length > 0 && <p className="mt-1 text-xs text-mist-400">Steps already tried: {ticket.attemptedSteps.join('; ')}</p>}
                </div>
                {ticket.photos?.length > 0 && (
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    {ticket.photos.map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl ring-1 ring-white/10">
                        <img src={url} alt="Complaint photo" className="aspect-square w-full object-cover" loading="lazy" />
                      </a>
                    ))}
                  </div>
                )}
                {ticket.linkedReports?.length > 0 && (
                  <div className="mt-4">
                    <p className="label-caps text-[0.65rem]">Linked duplicate reports</p>
                    <ul className="mt-2 space-y-2 text-sm">
                      {ticket.linkedReports.map((r, i) => (
                        <li key={i} className="rounded-xl bg-white/5 p-3">
                          <p className="text-mist-100">{r.description}</p>
                          <p className="mt-1 text-xs text-mist-500">{formatDateTime(r.at)} · {r.reason}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Conversation</h2>
                <div className="mt-4">
                  <TicketMessages messages={ticket.messages} viewer="admin" canReply={ticket.status !== 'closed'} onSend={reply} placeholder="Reply to the customer…" />
                </div>
              </section>
            </div>

            <div className="space-y-6">
              <StatusPanel ticketId={ticket.ticketId} allowed={data.allowedStatuses} onChanged={reload} />
              {['open', 'in_review'].includes(ticket.status) && <VisitPanel ticketId={ticket.ticketId} onBooked={reload} />}
              {ticket.status === 'visit_scheduled' && ticket.appointment?.status === 'scheduled' && !movingVisit && (
                <button className="btn-ghost" onClick={() => setMovingVisit(true)}><CalendarPlus className="h-4 w-4" /> Change the visit</button>
              )}
              {movingVisit && <VisitPanel ticketId={ticket.ticketId} moving onBooked={() => { setMovingVisit(false); reload(); }} />}

              {ticket.appointment && (
                <section className="card">
                  <h2 className="text-lg font-semibold">Service visit</h2>
                  <dl className="mt-3 divide-y divide-white/8">
                    <InfoRow label="When">{formatDateTime(ticket.appointment.scheduledAt)}</InfoRow>
                    <InfoRow label="Technician">{ticket.assignedTechnician?.name}</InfoRow>
                    <InfoRow label="Status"><JobStatusBadge status={ticket.appointment.status} /></InfoRow>
                    {ticket.visitConfirmation?.status && (
                      <InfoRow label="Customer">
                        {ticket.visitConfirmation.status === 'confirmed' && <Badge tone="green">Confirmed</Badge>}
                        {ticket.visitConfirmation.status === 'pending' && <Badge tone="orange">Not answered yet</Badge>}
                        {ticket.visitConfirmation.status === 'change_requested' && (
                          <span className="text-solar-fg">Asked for another time: {ticket.visitConfirmation.note}</span>
                        )}
                      </InfoRow>
                    )}
                  </dl>
                </section>
              )}

              <section className="card">
                <h2 className="text-lg font-semibold">Customer and warranty</h2>
                <dl className="mt-3 divide-y divide-white/8">
                  <InfoRow label="Customer">{ticket.customer?.name}</InfoRow>
                  {ticket.customer?.phone && <InfoRow label="Phone">{formatPhone(ticket.customer.phone)}</InfoRow>}
                  {ticket.order ? (
                    <InfoRow label="Order"><Link to={`/admin/orders/${ticket.order.orderId}`} className="sc-tap text-leaf-fg hover:underline">{ticket.order.orderId}</Link></InfoRow>
                  ) : (
                    <>
                      <InfoRow label="Order">Not a SolarCare installation</InfoRow>
                      <InfoRow label="Address">{[ticket.address?.line1, ticket.address?.area, ticket.address?.city].filter(Boolean).join(', ') || '—'}</InfoRow>
                    </>
                  )}
                  <InfoRow label="Warranty">
                    <span className={`inline-flex items-center gap-1.5 ${ticket.warranty?.underWarranty ? 'text-leaf-fg' : 'text-mist-300'}`}>
                      {ticket.warranty?.underWarranty ? <ShieldCheck className="h-4 w-4" /> : <ShieldX className="h-4 w-4" />} {ticket.warranty?.note}
                    </span>
                  </InfoRow>
                </dl>
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Timeline</h2>
                <div className="mt-4">
                  <TicketTimeline ticket={ticket} />
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
