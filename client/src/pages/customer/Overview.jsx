// Customer interface home (/customer): order and quote counts, the latest order with its
// timeline, or a button to get the first estimate.
import { Link } from 'react-router';
import { ArrowRight, Calculator, ClipboardList, CreditCard, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPKR, systemName } from '../../lib/format.js';
import OrderTimeline from '../../components/OrderTimeline.jsx';
import { LoadingState, ErrorState, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Clickable number tile.
function Stat({ icon: Icon, label, value, to }) {
  return (
    <Link to={to} className="card flex items-center gap-4 p-5 transition hover:ring-1 hover:ring-leaf-500/40">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="font-display text-2xl font-bold text-white">{value}</p>
        <p className="text-sm text-mist-400">{label}</p>
      </div>
    </Link>
  );
}

// Welcome, counts and the latest order.
export default function CustomerOverview() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData('/customer');
  const latest = data?.latestOrder;

  return (
    <div className="space-y-8">
      <div>
        <p className="label-caps">Welcome back</p>
        <h1 className="mt-2 text-3xl font-semibold">Assalam-o-Alaikum, {user?.name}</h1>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat icon={ClipboardList} label="Orders" value={data.stats.orders} to="/customer/orders" />
            <Stat icon={CreditCard} label="Awaiting your payment" value={data.stats.awaitingPayment} to="/customer/payments" />
            <Stat icon={FileText} label="Saved quotes" value={data.stats.savedQuotes} to="/customer/quote" />
          </div>

          {latest ? (
            <div className="card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="label-caps">Latest order</p>
                  <h2 className="mt-2 text-xl font-semibold">
                    {latest.orderId} · {systemName(latest)}
                  </h2>
                  <p className="mt-1 text-sm text-mist-400">Total {formatPKR(latest.totalAmount)}</p>
                </div>
                <div className="flex gap-2">
                  <OrderStatusBadge status={latest.status} />
                  <PaymentStatusBadge status={latest.payment?.status} />
                </div>
              </div>
              <div className="mt-6 grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
                <OrderTimeline order={latest} />
                <Link to={`/customer/orders/${latest.orderId}`} className="btn-ghost">
                  Order details <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="card flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold">Start your solar journey</h2>
                <p className="mt-1 text-mist-400">Get an estimate for your home, save it, and place your order in minutes.</p>
              </div>
              <Link to="/estimate" className="btn-primary">
                <Calculator className="h-4 w-4" /> Get an estimate
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
