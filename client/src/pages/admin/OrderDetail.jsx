// Admin interface order detail (/admin/orders/:orderId): payment proof review (approve /
// reject with reason), scheduling panel, installation details, activity log and progress.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Check, X, ExternalLink, Mail, Phone } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { PAYMENT_EMAIL_ATTEMPTS, PAYMENT_RETRY_COOLDOWN_SECONDS } from '../../lib/paymentFlow.js';
import { formatDate, formatDateTime, formatPKR, formatPhone, ORDER_STATUS_LABELS, systemName } from '../../lib/format.js';
import OrderTimeline from '../../components/OrderTimeline.jsx';
import { TextAreaField } from '../../components/FormField.jsx';
import { Alert, LoadingState, ErrorState, InfoRow, BackLink, OrderStatusBadge, PaymentStatusBadge, PageHeader } from '../../components/ui.jsx';
import SchedulePanel from './SchedulePanel.jsx';

// Payment proof review: view the screenshot, approve or reject with a reason.
function PaymentReview({ order, payment = order.payment, reviewId, onDone }) {
  const [mode, setMode] = useState(null); // null | 'reject'
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pay = payment || {};

  async function act(action) {
    setError('');
    if (action === 'reject' && reason.trim().length < 5) return setError('Explain the reason in a few words (at least 5 characters)');
    setBusy(true);
    try {
      const path = reviewId ? `payment-reviews/${reviewId}/${action}` : `payment/${action}`;
      const result = await api(`/admin/orders/${order.orderId}/${path}`, { method: 'POST', body: action === 'reject' ? { reason } : {} });
      onDone(action === 'approve'
        ? result.paymentProgress?.paidInFull
          ? 'Payment approved. The order is now paid in full.'
          : result.paymentProgress?.advanceJustCompleted
            ? `Payment approved. The advance is complete and the order can proceed. ${formatPKR(result.paymentProgress?.totalRemaining || 0)} remains on the full order.`
            : result.paymentProgress?.complete
              ? `Payment approved. ${formatPKR(result.paymentProgress?.totalRemaining || 0)} remains on the full order.`
              : `Payment approved. ${formatPKR(result.paymentProgress?.remaining || 0)} is still required to complete the advance.`
        : 'Payment rejected. The customer has been emailed the reason and can submit again.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {pay.proofUrl && (
        <a href={pay.proofUrl} target="_blank" rel="noreferrer" className="group block overflow-hidden rounded-xl border border-white/10 bg-white">
          <img src={pay.proofUrl} alt={`Payment screenshot for ${order.orderId}`} className="max-h-96 w-full object-contain" />
          <span className="flex items-center justify-center gap-1 bg-navy-950/80 py-1.5 text-xs text-mist-300 group-hover:text-white">
            Open full size <ExternalLink className="h-3 w-3" />
          </span>
        </a>
      )}
      <dl className="divide-y divide-white/8">
        <InfoRow label="Amount expected">{formatPKR(order.advanceAmount)} ({order.advancePercent}%)</InfoRow>
        <InfoRow label="Already received">{formatPKR(order.payment?.receivedAmount || 0)}</InfoRow>
        <InfoRow label="Advance remaining before approval">{formatPKR(Math.max(0, order.advanceAmount - (order.payment?.receivedAmount || 0)))}</InfoRow>
        <InfoRow label="Total remaining before approval">{formatPKR(Math.max(0, order.totalAmount - (order.payment?.receivedAmount || 0)))}</InfoRow>
        <InfoRow label="Amount submitted">{formatPKR(pay.amount ?? order.advanceAmount)}</InfoRow>
        <InfoRow label="Submitted">{formatDateTime(pay.submittedAt)}</InfoRow>
        {pay.verification?.checkedAt && (
          <InfoRow label="Email check">
            {({ checking: 'Automatic checks in progress', no_match: 'No matching transaction', ambiguous: 'Multiple possible matches', amount_mismatch: 'Submitted amount differs from advance', not_configured: 'Not configured', unavailable: 'Temporarily unavailable' })[pay.verification.outcome] || pay.verification.outcome}
            {pay.verification.attempts ? ` · ${pay.verification.attempts} attempt${pay.verification.attempts === 1 ? '' : 's'}` : ''}
          </InfoRow>
        )}
      </dl>
      {error && <Alert type="error">{error}</Alert>}
      {mode === 'reject' ? (
        <div className="space-y-3">
          <TextAreaField
            label="Reason (sent to the customer)"
            name="reason"
            rows={3}
            maxLength={300}
            placeholder="e.g. The amount in the screenshot does not match the advance due."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <button className="btn flex-1 bg-red-600 text-white hover:bg-red-500" onClick={() => act('reject')} disabled={busy}>
              <X className="h-4 w-4" /> {busy ? 'Rejecting…' : 'Reject payment'}
            </button>
            <button className="btn-ghost" onClick={() => setMode(null)} disabled={busy}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button className="btn-primary flex-1" onClick={() => act('approve')} disabled={busy}>
            <Check className="h-4 w-4" /> {busy ? 'Approving…' : 'Approve payment'}
          </button>
          <button className="btn-ghost" onClick={() => setMode('reject')} disabled={busy}>
            <X className="h-4 w-4" /> Reject
          </button>
        </div>
      )}
    </div>
  );
}

// Last day to pay the order balance. After it passes with money unpaid, the customer cannot open normal tickets.
function PaymentDueDate({ order, onDone }) {
  // The stored date is a Pakistan calendar day; en-CA gives YYYY-MM-DD for the date input.
  const saved = order.paymentDueDate ? new Date(order.paymentDueDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) : '';
  const [value, setValue] = useState(saved);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Saves the date; an empty date removes it.
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/admin/orders/${order.orderId}/payment-due`, { method: 'PATCH', body: { dueDate: value || null } });
      onDone(value ? 'Payment due date saved.' : 'Payment due date removed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-4">
      <label htmlFor="payment-due" className="field-label">Balance due date</label>
      <div className="flex gap-2">
        <input id="payment-due" type="date" className="input" value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="btn-ghost" disabled={busy || value === saved}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      <p className="mt-1.5 text-xs text-mist-500">After this day, an unpaid balance stops normal support tickets (never safety reports). Empty = no due date.</p>
      {error && <Alert type="error" className="mt-2">{error}</Alert>}
    </form>
  );
}

// Merges order status changes and payment events into one activity log.
function activityLog(order) {
  const events = [
    ...(order.statusHistory || []).map((h) => ({ at: h.at, title: ORDER_STATUS_LABELS[h.status] || h.status, note: h.note, by: h.by?.name })),
    ...(order.paymentHistory || []).map((p) => ({
      at: p.at,
      title: { submitted: 'Payment proof submitted', verified: 'Payment approved', rejected: 'Payment rejected' }[p.action],
      note: [p.amount != null && formatPKR(p.amount), p.note].filter(Boolean).join(' · '),
      by: p.by?.name,
      proofUrl: p.action === 'submitted' ? p.proofUrl : undefined,
    })),
  ];
  // Proofs submitted before payment history existed.
  if (order.payment?.submittedAt && !order.paymentHistory?.some((p) => p.action === 'submitted')) {
    events.push({ at: order.payment.submittedAt, title: 'Payment proof submitted', proofUrl: order.payment.proofUrl });
  }
  return events.sort((a, b) => new Date(b.at) - new Date(a.at));
}

// Loads the order and shows the panels that fit its current status.
export default function AdminOrderDetail() {
  const { orderId } = useParams();
  const { data, error, loading, reload } = useApiData(`/admin/orders/${orderId}`);
  const [notice, setNotice] = useState('');
  const order = data?.order;
  const customer = order?.customer;
  const paymentCheck = order?.payment?.verification || {};
  const paymentReadyForAdmin = !paymentCheck.outcome || (paymentCheck.attempts || 0) >= PAYMENT_EMAIL_ATTEMPTS;
  const pendingReviews = (order?.paymentReviews || []).filter((review) => review.status === 'pending');

  // Jump to the scheduling panel when opened from the Scheduling page.
  useEffect(() => {
    if (order && window.location.hash === '#schedule') document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth' });
  }, [order]);

  const done = (msg) => {
    setNotice(msg);
    reload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      <BackLink to="/admin/orders">All orders</BackLink>
      {loading && !order && <LoadingState label="Loading order…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {order && (
        <>
          <PageHeader
            label="Order"
            title={order.orderId}
            subtitle={`Placed ${formatDateTime(order.createdAt)} · ${systemName(order)}`}
            actions={
              <div className="flex gap-2">
                <OrderStatusBadge status={order.status} />
                <PaymentStatusBadge status={order.payment?.status} />
              </div>
            }
          />
          {notice && <Alert type="success" className="mb-6">{notice}</Alert>}

          <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-6">
              {pendingReviews.map((review) => (
                <section key={review._id} className="card ring-1 ring-solar-500/40">
                  <h2 className="mb-1 text-lg font-semibold">Verify payment</h2>
                  <p className="mb-4 text-xs text-mist-400">Queued for manual review · the customer may continue adding payments</p>
                  <PaymentReview order={order} payment={review} reviewId={review._id} onDone={done} />
                </section>
              ))}
              {order.payment?.status === 'submitted' && paymentReadyForAdmin && (
                <section className="card ring-1 ring-solar-500/40">
                  <h2 className="mb-4 text-lg font-semibold">Verify advance payment</h2>
                  <PaymentReview order={order} onDone={done} />
                </section>
              )}

              {order.payment?.status === 'submitted' && !paymentReadyForAdmin && (
                <Alert type="info">
                  {paymentCheck.outcome === 'checking'
                    ? 'A customer-requested payment check is currently running.'
                    : `The customer can request another bank-email check after the ${PAYMENT_RETRY_COOLDOWN_SECONDS}-second cooldown (${paymentCheck.attempts || 0} of ${PAYMENT_EMAIL_ATTEMPTS} used). Admin approval becomes available after the second unsuccessful attempt.`}
                </Alert>
              )}

              {order.status === 'payment_verified' && (
                <section id="schedule" className="card scroll-mt-24 ring-1 ring-leaf-500/40">
                  <h2 className="mb-4 text-lg font-semibold">Schedule installation</h2>
                  <SchedulePanel order={order} onScheduled={() => done('Installation scheduled. Stock reserved and emails sent to the customer and technician.')} />
                </section>
              )}

              {order.installation?.scheduledAt && (
                <section className="card">
                  <h2 className="text-lg font-semibold">Installation</h2>
                  <dl className="mt-4 divide-y divide-white/8">
                    <InfoRow label="Date & time">{formatDateTime(order.installation.scheduledAt)}</InfoRow>
                    <InfoRow label="Technician">{order.installation.technician?.name} {order.installation.technician?.phone && `· ${formatPhone(order.installation.technician.phone)}`}</InfoRow>
                    {order.installation.appointment?.location?.mapUrl && (
                      <InfoRow label="Location">
                        <a className="sc-tap inline-flex items-center gap-1 text-leaf-fg hover:underline" href={order.installation.appointment.location.mapUrl} target="_blank" rel="noreferrer">
                          Open in Maps <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </InfoRow>
                    )}
                    {order.installation.appointment?.notes && <InfoRow label="Notes">{order.installation.appointment.notes}</InfoRow>}
                  </dl>
                  {order.installation.reservedItems?.length > 0 && (
                    <>
                      <p className="mt-4 text-sm font-semibold text-white">Reserved stock</p>
                      <ul className="mt-2 grid gap-1 text-sm text-mist-300 sm:grid-cols-2">
                        {order.installation.reservedItems.map((i) => <li key={i.sku}>{i.quantity} × {i.name}</li>)}
                      </ul>
                    </>
                  )}
                </section>
              )}

              <section className="card">
                <h2 className="text-lg font-semibold">Activity</h2>
                <ol className="mt-4 space-y-4">
                  {activityLog(order).map((e, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-leaf-500" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{e.title}</p>
                        <p className="text-xs text-mist-400">
                          {formatDateTime(e.at)}{e.by ? ` · by ${e.by}` : ''}{e.note ? ` · ${e.note}` : ''}
                        </p>
                        {e.proofUrl && (
                          <a href={e.proofUrl} target="_blank" rel="noreferrer" className="sc-tap text-xs text-leaf-fg hover:underline">View screenshot</a>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Customer</h2>
                <Link to={`/admin/customers/${customer?._id}`} className="sc-tap mt-3 block font-semibold text-leaf-fg hover:underline">{customer?.name}</Link>
                <p className="mt-1 flex items-center gap-2 text-sm text-mist-300"><Mail className="h-4 w-4" /> {customer?.email}</p>
                {customer?.phone && <p className="mt-1 flex items-center gap-2 text-sm text-mist-300"><Phone className="h-4 w-4" /> {formatPhone(customer.phone)}</p>}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Order details</h2>
                <dl className="mt-4 divide-y divide-white/8">
                  <InfoRow label={order.system?.custom ? 'System' : 'Package'}>
                    {systemName(order)}
                    {order.system?.custom && (
                      <span className="block text-xs text-mist-500">
                        {order.system.panelCount} × {order.system.panelWatts || 585} W panels · {order.system.inverterLabel}
                      </span>
                    )}
                  </InfoRow>
                  <InfoRow label="Total price">{formatPKR(order.totalAmount)}</InfoRow>
                  <InfoRow label={`Advance (${order.advancePercent}%)`}>{formatPKR(order.advanceAmount)}</InfoRow>
                  {order.payment?.receiptNo && <InfoRow label="Receipt no.">{order.payment.receiptNo}</InfoRow>}
                  <InfoRow label="Address">{[order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ')}</InfoRow>
                  <InfoRow label="Preferred date">{formatDate(order.preferredDate)}</InfoRow>
                  {order.customerNotes && <InfoRow label="Customer notes">{order.customerNotes}</InfoRow>}
                  {order.quote && <InfoRow label="From quote">{order.quote.inputs?.monthlyUnits} units/month · needed {order.quote.result?.requiredKw} kW</InfoRow>}
                </dl>
                {order.status !== 'cancelled' && <PaymentDueDate key={order.paymentDueDate || 'none'} order={order} onDone={done} />}
                {order.payment?.status === 'rejected' && <Alert type="error" className="mt-4">Last proof rejected: {order.payment.rejectReason}</Alert>}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Progress</h2>
                <div className="mt-5"><OrderTimeline order={order} /></div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
