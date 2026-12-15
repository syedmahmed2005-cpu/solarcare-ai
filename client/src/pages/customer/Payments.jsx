// Customer interface payments list (/customer/payments): advance status for every order
// with a "Pay now" or "View order" button.
import { Link } from 'react-router';
import { CreditCard } from 'lucide-react';
import { formatDate, formatPKR, systemName } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Advance payments for all orders, with the next action for each.
export default function Payments() {
  const { data, error, loading, reload } = useApiData('/customer/orders');
  const orders = data?.orders;

  return (
    <div>
      <PageHeader label="Payments" title="Payments & verification" subtitle="Pay the required advance first, track verification, then settle the remaining order balance." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {orders?.length === 0 && (
        <EmptyState icon={CreditCard} title="No payments yet" text="Payments appear here after you place an order." action={<Link to="/customer/quote" className="btn-primary">Place an order</Link>} />
      )}
      <div className="space-y-4">
        {orders?.map((o) => {
          const status = o.payment?.status || 'not_submitted';
          const received = Number(o.payment?.receivedAmount) || (['verified', 'fully_paid'].includes(status) ? Number(o.payment?.amount) || 0 : 0);
          const advanceRemaining = Math.max(0, (Number(o.advanceAmount) || 0) - received);
          const remaining = Math.max(0, (Number(o.totalAmount) || 0) - received);
          const due = o.status !== 'cancelled' && status !== 'submitted' && remaining > 0;
          return (
            <div key={o._id} className="card flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold text-white">{o.orderId} · {systemName(o)}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <div className="rounded-lg bg-white/4 px-3 py-2"><span className="block text-xs text-mist-500">Required advance ({o.advancePercent}%)</span><strong className="text-white">{formatPKR(o.advanceAmount)}</strong></div>
                  <div className="rounded-lg bg-white/4 px-3 py-2"><span className="block text-xs text-mist-500">Received</span><strong className="text-white">{formatPKR(received)}</strong></div>
                  <div className="col-span-2 rounded-lg bg-white/4 px-3 py-2 sm:col-span-1"><span className="block text-xs text-mist-500">Total order balance</span><strong className="text-white">{formatPKR(remaining)}</strong></div>
                </div>
                {(o.payment?.submittedAt || (!received && o.payment?.amount != null)) && <p className="mt-2 text-xs text-mist-500">{!received && o.payment?.amount != null ? `Submitted amount ${formatPKR(o.payment.amount)}` : ''}{o.payment?.submittedAt ? `${!received && o.payment?.amount != null ? ' · ' : ''}Submitted ${formatDate(o.payment.submittedAt)}` : ''}</p>}
              </div>
              <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:flex-col sm:items-end">
                <PaymentStatusBadge status={status} />
                {due ? (
                  <Link to={`/customer/orders/${o.orderId}/payment`} className="btn-primary">{advanceRemaining > 0 ? 'Pay advance' : 'Pay balance'}</Link>
                ) : (
                  <Link to={`/customer/orders/${o.orderId}`} className="btn-ghost">View order</Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
