// Admin interface dashboard (/admin): today's orders, payments to verify, orders to schedule,
// scheduled installations, open tickets, low-stock alert, proof queue and upcoming jobs.
import { Link } from 'react-router';
import { ShoppingCart, CreditCard, CalendarCheck, CalendarClock, LifeBuoy, Boxes, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatDateTime, formatPKR, systemName } from '../../lib/format.js';
import { Alert, LoadingState, ErrorState, StatCard } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Stat tiles, low-stock alert, proof queue and upcoming installations.
export default function AdminDashboard() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData('/admin/dashboard');
  const s = data?.stats;

  return (
    <div className="space-y-8">
      <div>
        <p className="label-caps">Admin dashboard</p>
        <h1 className="mt-2 text-3xl font-semibold">Assalam-o-Alaikum, {user?.name}</h1>
        <p className="mt-2 text-mist-400">Here is what needs attention today.</p>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard icon={ShoppingCart} label="Orders today" value={s.todaysOrders} to="/admin/orders" />
            <StatCard icon={CreditCard} label="Payments to verify" value={s.pendingVerifications} to="/admin/payments" tone={s.pendingVerifications ? 'orange' : 'green'} />
            <StatCard icon={CalendarClock} label="Awaiting scheduling" value={s.awaitingScheduling} to="/admin/scheduling" tone={s.awaitingScheduling ? 'orange' : 'green'} />
            <StatCard icon={CalendarCheck} label="Scheduled installations" value={s.scheduledInstallations} to="/admin/scheduling" tone="sky" />
            <StatCard icon={LifeBuoy} label="Open tickets" value={s.openTickets} to="/admin/tickets" tone={s.openTickets ? 'orange' : 'green'} />
            <StatCard icon={Boxes} label="Low-stock items" value={s.lowStockItems} to="/admin/inventory?low=1" tone={s.lowStockItems ? 'red' : 'green'} />
          </div>

          {data.lowStock.length > 0 && (
            <Alert type="warning">
              <p className="font-semibold">Low stock: {data.lowStock.length} item{data.lowStock.length > 1 ? 's' : ''} at or below the alert level</p>
              <ul className="mt-1.5 space-y-0.5">
                {data.lowStock.map((i) => (
                  <li key={i._id}>
                    {i.name} — {i.available} {i.unit} available (alert at {i.lowStockThreshold})
                  </li>
                ))}
              </ul>
              <Link to="/admin/inventory?low=1" className="mt-2 inline-block font-semibold underline underline-offset-2">Open inventory</Link>
            </Alert>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Payment proofs waiting</h2>
                <Link to="/admin/payments" className="text-sm font-semibold text-leaf-fg hover:underline">View all</Link>
              </div>
              {data.recentProofs.length === 0 ? (
                <p className="mt-4 text-sm text-mist-400">Nothing to verify right now.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {data.recentProofs.map((o) => (
                    <li key={o._id}>
                      <Link to={`/admin/orders/${o.orderId}`} className="flex items-center justify-between gap-3 py-3 hover:text-white">
                        <span>
                          <span className="font-semibold text-white">{o.orderId}</span>
                          <span className="block text-sm text-mist-400">{o.customer?.name} · {systemName(o)}</span>
                        </span>
                        <span className="text-right text-sm">
                          <span className="font-semibold text-white">{formatPKR(o.advanceAmount)}</span>
                          <span className="block text-xs text-mist-500">{formatDateTime(o.payment?.submittedAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Upcoming installations</h2>
                <Link to="/admin/scheduling" className="text-sm font-semibold text-leaf-fg hover:underline">Scheduling</Link>
              </div>
              {data.upcoming.length === 0 ? (
                <p className="mt-4 text-sm text-mist-400">No installations scheduled yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {data.upcoming.map((a) => (
                    <li key={a._id}>
                      <Link to={`/admin/orders/${a.order?.orderId}`} className="flex items-center justify-between gap-3 py-3">
                        <span>
                          <span className="font-semibold text-white">{formatDateTime(a.scheduledAt)}</span>
                          <span className="block text-sm text-mist-400">{a.order?.orderId} · {a.customer?.name} · {a.order?.address?.area}</span>
                        </span>
                        <span className="flex items-center gap-1 text-sm text-mist-300">
                          {a.technician?.name} <ArrowRight className="h-4 w-4" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
