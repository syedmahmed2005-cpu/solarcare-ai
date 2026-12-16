// Customer interface order detail (/customer/orders/:orderId): progress timeline,
// advance payment status (with rejection reason), technician and order details.
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { CreditCard, ExternalLink, RotateCcw } from 'lucide-react';
import { formatDate, formatPKR, systemName, systemKw } from '../../lib/format.js';
import OrderTimeline from '../../components/OrderTimeline.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, InfoRow, BackLink, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { api, useApiData } from '../../lib/api.js';
import { PAYMENT_EMAIL_ATTEMPTS } from '../../lib/paymentFlow.js';

// Loads the order and shows progress, payment and details.
export default function OrderDetail() {
  const { orderId } = useParams();
  const location = useLocation();
  const { data, error, loading, reload } = useApiData(`/customer/orders/${orderId}`);
  const [retrying, setRetrying] = useState(false);
  const [retryMessage, setRetryMessage] = useState('');
  const [retryError, setRetryError] = useState('');
  const [now, setNow] = useState(Date.now());
  const order = data?.order;
  const pay = order?.payment || {};
  const received = Number(pay.receivedAmount) || (['verified', 'fully_paid'].includes(pay.status) ? Number(pay.amount) || 0 : 0);
  const advanceRemaining = Math.max(0, (Number(order?.advanceAmount) || 0) - received);
  const totalRemaining = Math.max(0, (Number(order?.totalAmount) || 0) - received);
  const pendingReviewAmount = (order?.paymentReviews || []).filter((review) => review.status === 'pending').reduce((sum, review) => sum + (Number(review.amount) || 0), 0);
  const availableToSubmit = Math.max(0, totalRemaining - pendingReviewAmount);
  const canPay = order?.status !== 'cancelled' && pay.status !== 'submitted' && availableToSubmit > 0;
  const attempts = pay.verification?.attempts || 0;
  const retryAvailable = pay.status === 'submitted' && ['no_match', 'unavailable', 'not_configured', 'ambiguous', 'amount_mismatch'].includes(pay.verification?.outcome) && attempts < PAYMENT_EMAIL_ATTEMPTS;
  const retryAt = pay.verification?.nextRetryAt ? new Date(pay.verification.nextRetryAt).getTime() : 0;
  const retrySeconds = retryAvailable ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;

  useEffect(() => {
    if (!retryAvailable || retrySeconds === 0) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [retryAvailable, retrySeconds]);

  async function retryVerification() {
    setRetrying(true);
    setRetryMessage('');
    setRetryError('');
    try {
      const result = await api(`/customer/orders/${order.orderId}/payment/retry`, { method: 'POST' });
      setRetryMessage(result.autoVerified ? result.message : '');
      setNow(Date.now());
      reload();
    } catch (requestError) {
      setRetryError(requestError.message);
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div>
      <BackLink to="/customer/orders">All orders</BackLink>
      {loading && <LoadingState label="Loading order…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {order && (
        <>
          <PageHeader
            label="Order details"
            title={order.orderId}
            subtitle={`Placed on ${formatDate(order.createdAt)} · ${systemName(order)}`}
            actions={
              <div className="flex gap-2">
                <OrderStatusBadge status={order.status} />
                <PaymentStatusBadge status={pay.status} />
              </div>
            }
          />

          {location.state?.paymentSubmitted && (
            <Alert type="success" className="mb-6">
              {location.state?.verificationMessage || 'Payment proof submitted. We will notify you once it is verified.'}
            </Alert>
          )}

          <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.1fr]">
            <div className="card">
              <h2 className="text-lg font-semibold">Order progress</h2>
              <div className="mt-6">
                <OrderTimeline order={order} />
              </div>
            </div>

            <div className="space-y-6">
              <div className="card">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">Order payments</h2>
                  <PaymentStatusBadge status={pay.status} />
                </div>
                <dl className="mt-4 divide-y divide-white/8">
                  <InfoRow label={`Advance (${order.advancePercent}%)`}>{formatPKR(order.advanceAmount)}</InfoRow>
                  <InfoRow label="Already received">{formatPKR(received)}</InfoRow>
                  <InfoRow label="Advance remaining">{formatPKR(advanceRemaining)}</InfoRow>
                  <InfoRow label="Total remaining">{formatPKR(totalRemaining)}</InfoRow>
                  {pendingReviewAmount > 0 && <InfoRow label="Waiting for admin review">{formatPKR(pendingReviewAmount)}</InfoRow>}
                  {pay.amount != null && <InfoRow label="Amount submitted">{formatPKR(pay.amount)}</InfoRow>}
                  {pay.submittedAt && <InfoRow label="Submitted">{formatDate(pay.submittedAt, true)}</InfoRow>}
                  {pay.verifiedAt && <InfoRow label="Verified">{formatDate(pay.verifiedAt, true)}</InfoRow>}
                  {pay.proofUrl && (
                    <InfoRow label="Screenshot">
                      <a href={pay.proofUrl} target="_blank" rel="noreferrer" className="sc-tap inline-flex items-center gap-1 text-leaf-fg hover:underline">
                        View <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </InfoRow>
                  )}
                </dl>
                {pay.status === 'rejected' && (
                  <Alert type="error" className="mt-4">
                    Your payment proof was rejected{pay.rejectReason ? `: ${pay.rejectReason}` : '.'} Please submit it again.
                  </Alert>
                )}
                {pay.status === 'partially_paid' && (
                  <Alert type="info" className="mt-4">
                    Your payment was approved. {advanceRemaining > 0
                      ? `Pay ${formatPKR(advanceRemaining)} more to complete the advance and proceed.`
                      : `Your advance is complete. The total order balance is ${formatPKR(totalRemaining)}.`}
                  </Alert>
                )}
                {pay.status === 'verified' && totalRemaining > 0 && (
                  <Alert type="info" className="mt-4">
                    Your advance is complete and the order can proceed. You can pay the remaining {formatPKR(totalRemaining)} from your wallet.
                  </Alert>
                )}
                {pay.status === 'submitted' && (
                  <Alert type="info" className="mt-4">
                    {pay.verification?.outcome === 'checking'
                      ? 'A Meezan email check is currently in progress.'
                      : retryAvailable
                        ? `No matching Meezan credit email was found on attempt ${attempts} of ${PAYMENT_EMAIL_ATTEMPTS}. You can request another check${retrySeconds ? ` in ${retrySeconds} seconds` : ' now'}.`
                        : `No unique recent bank-email match was found${attempts ? ` after ${attempts} attempts` : ''}, so this payment is waiting for admin verification.`}
                  </Alert>
                )}
                {pendingReviewAmount > 0 && (
                  <Alert type="info" className="mt-4">
                    {formatPKR(pendingReviewAmount)} is in manual review. You do not need to wait—you may submit another payment now.
                  </Alert>
                )}
                {retryMessage && <Alert type="success" className="mt-4">{retryMessage}</Alert>}
                {retryError && <Alert type="error" className="mt-4">{retryError}</Alert>}
                {retryAvailable && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    <button type="button" className="btn-primary w-full" onClick={retryVerification} disabled={retrying || retrySeconds > 0}>
                      <RotateCcw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                      {retrying ? 'Checking…' : retrySeconds > 0 ? `Retry in ${retrySeconds}s` : `Retry check (${attempts + 1} of ${PAYMENT_EMAIL_ATTEMPTS})`}
                    </button>
                    <Link to={`/customer/orders/${order.orderId}/payment`} className="btn-ghost w-full">
                      <CreditCard className="h-4 w-4" /> Edit proof
                    </Link>
                  </div>
                )}
                {canPay && (
                  <Link to={`/customer/orders/${order.orderId}/payment`} className="btn-primary mt-5 w-full">
                    <CreditCard className="h-4 w-4" /> {advanceRemaining > 0 ? 'Pay remaining advance' : 'Pay order balance'}
                  </Link>
                )}
              </div>

              <div className="card">
                <h2 className="text-lg font-semibold">Details</h2>
                <dl className="mt-4 divide-y divide-white/8">
                  <InfoRow label={order.system?.custom ? 'System' : 'Package'}>
                    {systemName(order)} ({systemKw(order)} kW)
                    {order.system?.custom && (
                      <span className="block text-xs text-mist-500">
                        {order.system.panelCount} × {order.system.panelWatts || 585} W panels · {order.system.inverterLabel}
                      </span>
                    )}
                  </InfoRow>
                  <InfoRow label="Total price">{formatPKR(order.totalAmount)}</InfoRow>
                  <InfoRow label="Installation address">{[order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ')}</InfoRow>
                  <InfoRow label="Preferred date">{formatDate(order.preferredDate)}</InfoRow>
                  {order.installation?.scheduledAt && <InfoRow label="Scheduled for">{formatDate(order.installation.scheduledAt, true)}</InfoRow>}
                  {order.installation?.technician?.name && (
                    <InfoRow label="Technician">
                      {order.installation.technician.name}
                      {order.installation.technician.phone ? ` · +${order.installation.technician.phone}` : ''}
                    </InfoRow>
                  )}
                  {order.payment?.receiptNo && <InfoRow label="Receipt no.">{order.payment.receiptNo}</InfoRow>}
                  {order.customerNotes && <InfoRow label="Your notes">{order.customerNotes}</InfoRow>}
                </dl>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
