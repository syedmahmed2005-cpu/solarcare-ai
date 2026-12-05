// Customer interface order detail (/customer/orders/:orderId): progress timeline,
// advance payment status (with rejection reason), technician and order details.
import { Link, useLocation, useParams } from 'react-router';
import { CreditCard, ExternalLink } from 'lucide-react';
import { formatDate, formatPKR, systemName, systemKw } from '../../lib/format.js';
import OrderTimeline from '../../components/OrderTimeline.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, InfoRow, BackLink, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Loads the order and shows progress, payment and details.
export default function OrderDetail() {
  const { orderId } = useParams();
  const location = useLocation();
  const { data, error, loading, reload } = useApiData(`/customer/orders/${orderId}`);
  const order = data?.order;
  const pay = order?.payment || {};
  const canPay = order?.status === 'pending' && ['not_submitted', 'rejected'].includes(pay.status || 'not_submitted');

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
                  <h2 className="text-lg font-semibold">Advance payment</h2>
                  <PaymentStatusBadge status={pay.status} />
                </div>
                <dl className="mt-4 divide-y divide-white/8">
                  <InfoRow label={`Advance (${order.advancePercent}%)`}>{formatPKR(order.advanceAmount)}</InfoRow>
                  {pay.amount != null && <InfoRow label="Amount submitted">{formatPKR(pay.amount)}</InfoRow>}
                  {pay.reference && <InfoRow label="Transaction reference">{pay.reference}</InfoRow>}
                  {pay.submittedAt && <InfoRow label="Submitted">{formatDate(pay.submittedAt, true)}</InfoRow>}
                  {pay.verifiedAt && <InfoRow label="Verified">{formatDate(pay.verifiedAt, true)}</InfoRow>}
                  {pay.proofUrl && (
                    <InfoRow label="Screenshot">
                      <a href={pay.proofUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-leaf-fg hover:underline">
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
                {pay.status === 'submitted' && (
                  <Alert type="info" className="mt-4">
                    {pay.verification?.outcome === 'checking'
                      ? 'We are checking recent Meezan credit emails. Up to three attempts will be made before this payment is sent for admin approval.'
                      : `No unique recent bank-email match was found${pay.verification?.attempts ? ` after ${pay.verification.attempts} attempts` : ''}, so this payment is waiting for admin verification.`}
                  </Alert>
                )}
                {canPay && (
                  <Link to={`/customer/orders/${order.orderId}/payment`} className="btn-primary mt-5 w-full">
                    <CreditCard className="h-4 w-4" /> Submit advance payment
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
