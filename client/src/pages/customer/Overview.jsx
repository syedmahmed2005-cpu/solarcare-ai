// Customer interface home (/customer): order and quote counts, the latest order with its
// timeline, or a button to get the first estimate.
import { Link } from 'react-router';
import { ArrowRight, Calculator, ClipboardList, CreditCard, FileText, LifeBuoy, Plus, WalletCards } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPKR, systemName } from '../../lib/format.js';
import OrderTimeline from '../../components/OrderTimeline.jsx';
import { LoadingState, ErrorState, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Clickable number tile.
function Stat({ icon: Icon, label, value, to, tone = 'green', hint }) {
  const tones = {
    green: 'bg-leaf-500/10 text-leaf-fg',
    orange: 'bg-solar-500/10 text-solar-fg',
    sky: 'bg-sky-500/10 text-sky-fg',
  };
  return (
    <Link to={to} className="sc-overview-stat card group flex min-h-32 flex-col justify-between p-4 transition hover:-translate-y-0.5 hover:border-leaf-500/30">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-mist-400">{label}</p>
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3">
        <p className="font-display text-2xl font-semibold text-white">{value}</p>
        <p className="mt-0.5 text-xs text-mist-500">{hint}</p>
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
    <div className="sc-customer-overview space-y-6">
      <section className="sc-overview-hero relative overflow-hidden rounded-2xl border border-leaf-500/15 bg-linear-to-r from-navy-950 via-navy-950 to-leaf-500/14 px-5 py-7 shadow-sm sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full bg-leaf-500/12 blur-3xl" />
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/5 opacity-20 sm:grid sm:grid-cols-6 sm:gap-1 sm:p-8" aria-hidden="true">
          {Array.from({ length: 30 }, (_, index) => <span key={index} className="rounded-sm border border-leaf-400/20 bg-leaf-400/8" />)}
        </div>
        <div className="relative max-w-2xl">
          <p className="label-caps text-leaf-fg">Customer workspace</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Assalam-o-Alaikum, {user?.name}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-mist-400">Manage your solar orders, payments, installation progress and support from one clear dashboard.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/estimate" className="btn-primary"><Plus className="h-4 w-4" /> Get an estimate</Link>
            <Link to="/customer/tickets/new" className="btn-ghost"><LifeBuoy className="h-4 w-4" /> Report an issue</Link>
          </div>
        </div>
      </section>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="sc-overview-stats grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat icon={ClipboardList} label="Total orders" value={data.stats.orders} hint="All solar orders" to="/customer/orders" />
            <Stat icon={CreditCard} label="Payment required" value={data.stats.awaitingPayment} hint="Orders awaiting payment" tone="orange" to="/customer/payments" />
            <Stat icon={WalletCards} label="Remaining balance" value={formatPKR(data.stats.walletBalance)} hint="Across active orders" tone="sky" to="/customer/wallet" />
            <Stat icon={FileText} label="Saved quotes" value={data.stats.savedQuotes} hint="Ready to review" to="/customer/quote" />
          </div>

          {latest ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.65fr)]">
            <section className="card">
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
              <div className="mt-5 grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
                <OrderTimeline order={latest} />
                <Link to={`/customer/orders/${latest.orderId}`} className="btn-ghost">
                  Order details <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </section>
            <aside className="card h-fit">
              <p className="label-caps">Quick actions</p>
              <h2 className="mt-1.5 text-lg font-semibold">What do you need?</h2>
              <div className="mt-4 space-y-1.5">
                <Link to="/customer/payments" className="flex items-center justify-between rounded-lg px-3 py-3 text-sm font-medium transition hover:bg-white/5"><span className="flex items-center gap-3"><CreditCard className="h-4 w-4 text-leaf-fg" /> Make a payment</span><ArrowRight className="h-4 w-4 text-mist-500" /></Link>
                <Link to="/customer/wallet" className="flex items-center justify-between rounded-lg px-3 py-3 text-sm font-medium transition hover:bg-white/5"><span className="flex items-center gap-3"><WalletCards className="h-4 w-4 text-sky-fg" /> View wallet</span><ArrowRight className="h-4 w-4 text-mist-500" /></Link>
                <Link to="/customer/tickets" className="flex items-center justify-between rounded-lg px-3 py-3 text-sm font-medium transition hover:bg-white/5"><span className="flex items-center gap-3"><LifeBuoy className="h-4 w-4 text-solar-fg" /> Get support</span><ArrowRight className="h-4 w-4 text-mist-500" /></Link>
                <Link to="/customer/quote" className="flex items-center justify-between rounded-lg px-3 py-3 text-sm font-medium transition hover:bg-white/5"><span className="flex items-center gap-3"><Calculator className="h-4 w-4 text-leaf-fg" /> Review quotes</span><ArrowRight className="h-4 w-4 text-mist-500" /></Link>
              </div>
            </aside>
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
