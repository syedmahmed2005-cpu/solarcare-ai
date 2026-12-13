// Customer interface ticket detail (/customer/tickets/:ticketId): safety advice when needed,
// warranty for this complaint, status timeline, the visit (confirm it or ask for another time),
// photos and the conversation.
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { CalendarCheck, CalendarClock, ShieldAlert, ShieldCheck, ShieldX, Wrench } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate, formatDateTime, pkDateString, TICKET_CATEGORY_LABELS } from '../../lib/format.js';
import { Alert, BackLink, ErrorState, InfoRow, JobStatusBadge, LoadingState, PageHeader, TicketStatusBadge } from '../../components/ui.jsx';
import TicketTimeline from '../../components/TicketTimeline.jsx';
import TicketMessages from '../../components/TicketMessages.jsx';

const VISIT_WINDOWS = [
  { value: 'morning', label: 'Morning · 9:00 am–12:00 pm' },
  { value: 'afternoon', label: 'Afternoon · 12:00–3:00 pm' },
  { value: 'evening', label: 'Evening · 3:00–6:00 pm' },
];

// Lets the customer confirm an existing visit, schedule one, or move it to another available
// date and time. The server assigns a qualified technician immediately.
function VisitCard({ ticket, onChanged }) {
  const visit = ticket.appointment;
  const [editing, setEditing] = useState(!visit);
  const [date, setDate] = useState(pkDateString(1));
  const [window, setWindow] = useState('morning');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = ticket.visitConfirmation?.status;
  const canAnswer = ticket.status === 'visit_scheduled' && visit?.status === 'scheduled';
  const canSchedule = ['open', 'in_review', 'visit_scheduled'].includes(ticket.status) && (!visit || visit.status === 'scheduled');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await api(`/customer/tickets/${ticket.ticketId}/visit-response`, { method: 'POST', body: { response: 'confirm' } });
      onChanged('Visit time confirmed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function schedule(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api(`/customer/tickets/${ticket.ticketId}/visit-schedule`, { method: 'POST', body: { date, window } });
      setEditing(false);
      onChanged(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Wrench className="h-5 w-5 text-solar-fg" /> {visit ? 'Technician visit' : 'Schedule a technician visit'}</h2>
      {visit ? (
        <dl className="mt-3 divide-y divide-white/8">
          <InfoRow label="When">{formatDateTime(visit.scheduledAt)}</InfoRow>
          <InfoRow label="Technician">{ticket.assignedTechnician?.name}</InfoRow>
          <InfoRow label="Visit status"><JobStatusBadge status={visit.status} /></InfoRow>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-mist-300">Choose a date and time. We will check availability and assign the right technician immediately.</p>
      )}

      <div className="mt-4 space-y-3">
        {error && <Alert type="error">{error}</Alert>}
        {visit && answer === 'confirmed' && !editing && <Alert type="success">You selected and confirmed this visit time.</Alert>}
        {visit && answer === 'change_requested' && !editing && <Alert type="info">Your earlier change request is waiting. You can now select a new date below.</Alert>}

        {canAnswer && !editing && (
          <div className="flex flex-wrap gap-2">
            {answer !== 'confirmed' && <button type="button" className="btn-primary" onClick={confirm} disabled={busy}><CalendarCheck className="h-4 w-4" /> Confirm this time</button>}
            <button type="button" className="btn-ghost" onClick={() => { setEditing(true); setError(''); }} disabled={busy}><CalendarClock className="h-4 w-4" /> Change schedule</button>
          </div>
        )}

        {canSchedule && editing && (
          <form className="space-y-3" onSubmit={schedule}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium text-mist-200">
                Visit date
                <input type="date" className="input" min={pkDateString(1)} max={pkDateString(30)} value={date} onChange={(event) => setDate(event.target.value)} required />
              </label>
              <label className="space-y-1.5 text-sm font-medium text-mist-200">
                Preferred time
                <select className="input" value={window} onChange={(event) => setWindow(event.target.value)}>
                  {VISIT_WINDOWS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
            <p className="text-xs text-mist-400">We only confirm the visit if a qualified technician is free during this time.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy}><CalendarCheck className="h-4 w-4" /> {busy ? 'Checking availability…' : visit ? 'Check and change visit' : 'Check and schedule visit'}</button>
              {visit && <button type="button" className="btn-ghost" onClick={() => { setEditing(false); setError(''); }} disabled={busy}>Cancel</button>}
            </div>
          </form>
        )}
      </div>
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

  function visitChanged(message) {
    setNotice({ type: 'success', text: message });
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

              {['open', 'in_review', 'visit_scheduled'].includes(ticket.status) && <VisitCard ticket={ticket} onChanged={visitChanged} />}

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
