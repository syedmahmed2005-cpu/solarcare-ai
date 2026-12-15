// Customer interface "My Orders" list (/customer/orders): every order with its
// order status and payment status; a row opens the order detail.
import { Link } from 'react-router';
import { ClipboardList, Plus } from 'lucide-react';
import { formatDate, formatPKR, systemName } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, OrderStatusBadge, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Loads the customer's orders and shows them as a table.
export default function Orders() {
  const { data, error, loading, reload } = useApiData('/customer/orders');
  const orders = data?.orders;

  return (
    <div>
      <PageHeader
        label="My orders"
        title="Orders"
        subtitle="Track each order from placement to completed installation."
        actions={
          <Link to="/customer/quote" className="btn-primary">
            <Plus className="h-4 w-4" /> New order
          </Link>
        }
      />
      {loading && <LoadingState label="Loading orders…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {orders?.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title="No orders yet"
          text="Get an estimate or pick a package to place your first order."
          action={<Link to="/estimate" className="btn-primary">Get an estimate</Link>}
        />
      )}

      {orders?.length > 0 && (
        <div className="sc-customer-orders card overflow-hidden p-0">
          <div className="hidden grid-cols-[1.1fr_1.4fr_1fr_1fr_1.2fr] gap-4 border-b border-white/8 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-mist-500 md:grid">
            <span>Order</span>
            <span>Package</span>
            <span>Total</span>
            <span>Status</span>
            <span>Payment</span>
          </div>
          <ul className="divide-y divide-white/8">
            {orders.map((o) => (
              <li key={o._id}>
                <Link
                  to={`/customer/orders/${o.orderId}`}
                  className="sc-customer-order-row grid gap-2 px-6 py-4 transition hover:bg-white/3 md:grid-cols-[1.1fr_1.4fr_1fr_1fr_1.2fr] md:items-center md:gap-4"
                >
                  <span>
                    <span className="font-display font-semibold text-white">{o.orderId}</span>
                    <span className="block text-xs text-mist-500">{formatDate(o.createdAt)}</span>
                  </span>
                  <span className="text-sm text-mist-300">{systemName(o)}</span>
                  <span className="text-sm font-semibold text-white">{formatPKR(o.totalAmount)}</span>
                  <span><OrderStatusBadge status={o.status} /></span>
                  <span><PaymentStatusBadge status={o.payment?.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
