// Admin interface orders list (/admin/orders): status tabs with counts, payment filter
// and search by order ID or customer.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Search, ClipboardList } from 'lucide-react';
import { formatDate, formatPKR, ORDER_STATUS_LABELS, systemName } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

const TABS = ['', 'pending', 'payment_verified', 'scheduled', 'in_progress', 'completed', 'cancelled'];

// Order table driven by the status / payment / search filters in the URL.
export default function AdminOrders() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const payment = params.get('payment') || '';
  const q = params.get('q') || '';
  const [search, setSearch] = useState(q);

  const query = new URLSearchParams(Object.entries({ status, payment, q }).filter(([, v]) => v)).toString();
  const { data, error, loading, reload } = useApiData(`/admin/orders${query ? `?${query}` : ''}`);
  const counts = data?.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  return (
    <div>
      <PageHeader label="Orders" title="All orders" subtitle="Filter by status, search by order ID or customer, and open an order to act on it." />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t || 'all'}
            onClick={() => setParam('status', t)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition ${
              status === t ? 'bg-leaf-500/15 text-leaf-fg ring-leaf-500/40' : 'text-mist-400 ring-white/10 hover:text-white'
            }`}
          >
            {t ? ORDER_STATUS_LABELS[t] : 'All'} <span className="text-mist-500">{t ? counts[t] || 0 : total}</span>
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setParam('q', search.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
          <input className="input pl-10" placeholder="Search order ID, customer name, email or phone…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search orders" />
        </form>
        <select className="input sm:w-56" value={payment} onChange={(e) => setParam('payment', e.target.value)} aria-label="Payment status">
          <option value="">Any payment status</option>
          <option value="not_submitted">Advance due</option>
          <option value="submitted">Awaiting verification</option>
          <option value="partially_paid">Partially paid</option>
          <option value="verified">Verified</option>
          <option value="fully_paid">Fully paid</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading && <LoadingState label="Loading orders…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.orders.length === 0 && <EmptyState icon={ClipboardList} title="No orders match" text="Try another filter or search." />}
      {data?.orders.length > 0 && (
        <div className="sc-responsive-orders card overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Order</th>
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-5 py-3 font-semibold">Package</th>
                <th className="px-5 py-3 font-semibold">Total</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {data.orders.map((o) => (
                <tr key={o._id} className="transition hover:bg-white/3">
                  <td className="px-5 py-3.5">
                    <Link to={`/admin/orders/${o.orderId}`} className="sc-tap font-display font-semibold text-white hover:text-leaf-fg">{o.orderId}</Link>
                    <span className="block text-xs text-mist-500">{formatDate(o.createdAt)}</span>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="text-white">{o.customer?.name}</span>
                    <span className="block text-xs text-mist-500">{o.address?.area}</span>
                  </td>
                  <td className="px-5 py-3.5 text-mist-300">{systemName(o)}</td>
                  <td className="px-5 py-3.5 font-semibold text-white">{formatPKR(o.totalAmount)}</td>
                  <td className="px-5 py-3.5"><OrderStatusBadge status={o.status} /></td>
                  <td className="px-5 py-3.5"><PaymentStatusBadge status={o.payment?.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
