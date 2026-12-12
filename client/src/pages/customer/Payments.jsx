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
      <PageHeader label="Payments" title="Advance payments" subtitle="Submit the advance for new orders and follow verification." />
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
              <div>
                <p className="font-display font-semibold text-white">{o.orderId} · {systemName(o)}</p>
                <p className="text-sm text-mist-400">
                  Advance {formatPKR(o.advanceAmount)} ({o.advancePercent}%)
                  {received > 0 ? ` · received ${formatPKR(received)} · total remaining ${formatPKR(remaining)}` : ''}
                  {!received && o.payment?.amount != null ? ` · entered ${formatPKR(o.payment.amount)}` : ''}
                  {o.payment?.submittedAt ? ` · submitted ${formatDate(o.payment.submittedAt)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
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
