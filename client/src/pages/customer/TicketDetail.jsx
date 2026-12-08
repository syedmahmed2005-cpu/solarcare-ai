// Customer interface ticket detail (/customer/tickets/:ticketId): safety advice when needed,
// warranty for this complaint, status timeline, the visit (confirm it or ask for another time),
// photos and the conversation.
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { CalendarCheck, CalendarClock, ShieldAlert, ShieldCheck, ShieldX, Wrench } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate, formatDateTime, TICKET_CATEGORY_LABELS } from '../../lib/format.js';
import { Alert, BackLink, ErrorState, InfoRow, JobStatusBadge, LoadingState, PageHeader, TicketStatusBadge } from '../../components/ui.jsx';
import TicketTimeline from '../../components/TicketTimeline.jsx';
import TicketMessages from '../../components/TicketMessages.jsx';

// Booked visit with buttons to confirm it or ask for another time.
function VisitCard({ ticket, onAnswered }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const visit = ticket.appointment;
  const answer = ticket.visitConfirmation?.status;
  const canAnswer = ticket.status === 'visit_scheduled' && visit?.status === 'scheduled';

  // Sends "confirm" or "change" (with the times that suit better).
  async function respond(response) {
    if (response === 'change' && note.trim().length < 5) return setError('Tell us which days or times suit you better.');
    setBusy(true);
    setError('');
    try {
      await api(`/customer/tickets/${ticket.ticketId}/visit-response`, { method: 'POST', body: { response, ...(response === 'change' ? { note: note.trim() } : {}) } });
      setAsking(false);
      setNote('');
      onAnswered();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Wrench className="h-5 w-5 text-solar-fg" /> Technician visit</h2>
      <dl className="mt-3 divide-y divide-white/8">
        <InfoRow label="When">{formatDateTime(visit.scheduledAt)}</InfoRow>
        <InfoRow label="Technician">{ticket.assignedTechnician?.name}</InfoRow>
        <InfoRow label="Visit status"><JobStatusBadge status={visit.status} /></InfoRow>
      </dl>
      {canAnswer && (
        <div className="mt-4 space-y-3">
          {error && <Alert type="error">{error}</Alert>}
          {answer === 'confirmed' && <Alert type="success">You confirmed this time. Thank you!</Alert>}
          {answer === 'change_requested' && <Alert type="info">You asked for another time ({ticket.visitConfirmation.note}). We will send you the new time.</Alert>}
          {answer !== 'confirmed' && !asking && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => respond('confirm')} disabled={busy}><CalendarCheck className="h-4 w-4" /> Confirm this time</button>
              <button className="btn-ghost" onClick={() => setAsking(true)} disabled={busy}><CalendarClock className="h-4 w-4" /> Request another time</button>
            </div>
          )}
          {answer === 'confirmed' && !asking && (
            <button className="btn-ghost" onClick={() => setAsking(true)}><CalendarClock className="h-4 w-4" /> Need another time?</button>
          )}
          {asking && (
            <div className="space-y-2">
              <textarea className="input" rows={2} placeholder="e.g. Any weekday after 2 pm, or Saturday morning" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Times that suit you" />
              <div className="flex gap-2">
                <button className="btn-primary" onClick={() => respond('change')} disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
                <button className="btn-ghost" onClick={() => setAsking(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// Loads the ticket and shows all sections.
export default function CustomerTicketDetail() {
  const { ticketId } = useParams();
  const { state } = useLocation();
  const { data, error, loading, reload } = useApiData(`/customer/tickets/${ticketId}`);
  const [notice, setNotice] = useState(state?.justCreated ? { type: state.duplicate ? 'info' : 'success', text: state.message } : null);
  const ticket = data?.ticket;

  // Posts a reply and reloads.
  async function reply(text) {
    await api(`/customer/tickets/${ticketId}/replies`, { method: 'POST', body: { text } });
    setNotice(null);
    reload();
  }

  return (
    <div>
      <BackLink to="/customer/tickets">Support tickets</BackLink>
      {loading && !ticket && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {ticket && (
        <>
          <PageHeader
            label="Support ticket"
            title={`${ticket.ticketId} · ${TICKET_CATEGORY_LABELS[ticket.category]}`}
            subtitle={`${ticket.order ? `Order ${ticket.order.orderId}` : 'System not installed by SolarCare'} · opened ${formatDate(ticket.createdAt)}`}
            actions={<TicketStatusBadge status={ticket.status} />}
          />
          {notice && <Alert type={notice.type} className="mb-5">{notice.text}</Alert>}

          {ticket.safetyRelated && ticket.status !== 'resolved' && ticket.status !== 'closed' && (
            <div className="mb-6 rounded-2xl border border-red-500/40 bg-red-500/10 p-5">
              <p className="flex items-center gap-2 font-display text-lg font-semibold text-danger-fg">
                <ShieldAlert className="h-5 w-5" /> Safety first
              </p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mist-100">
                {ticket.safetyAdvice.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Conversation</h2>
                <div className="mt-4">
                  <TicketMessages
                    messages={ticket.messages}
                    viewer="customer"
                    canReply={ticket.status !== 'closed'}
                    onSend={reply}
                    placeholder={ticket.status === 'resolved' ? 'Problem back? Reply here and we will reopen the ticket.' : 'Add more details or answer our questions…'}
                  />
                </div>
              </section>
              {ticket.photos?.length > 0 && (
                <section className="card">
                  <h2 className="text-lg font-semibold">Your photos</h2>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    {ticket.photos.map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl ring-1 ring-white/10">
                        <img src={url} alt="Complaint photo" className="aspect-square w-full object-cover" loading="lazy" />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Status</h2>
                <div className="mt-4">
                  <TicketTimeline ticket={ticket} />
                </div>
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Warranty</h2>
                <p className={`mt-3 flex items-start gap-2 text-sm ${ticket.warranty?.underWarranty ? 'text-leaf-fg' : 'text-mist-300'}`}>
                  {ticket.warranty?.underWarranty ? <ShieldCheck className="h-5 w-5 shrink-0" /> : <ShieldX className="h-5 w-5 shrink-0" />}
                  <span>
                    {ticket.warranty?.underWarranty ? 'Covered by warranty. ' : 'Not covered by warranty. '}
                    {ticket.warranty?.note}
                  </span>
                </p>
              </section>

              {ticket.appointment && <VisitCard ticket={ticket} onAnswered={reload} />}

              <p className="text-sm text-mist-400">
                Need anything else? <Link to="/customer/tickets/new" className="font-semibold text-leaf-fg hover:underline">Report another problem</Link>
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
