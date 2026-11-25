// Admin interface customer detail (/admin/customers/:id): contact details, orders,
// every payment event and saved quotes.
import { Link, useParams } from 'react-router';
import { Mail, Phone, MapPin } from 'lucide-react';
import { formatDate, formatDateTime, formatPKR, formatPhone, systemName, chosenOption } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, BackLink, OrderStatusBadge, PaymentStatusBadge, Badge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

const ACTION_TONE = { submitted: 'sky', verified: 'green', rejected: 'red' };

// Loads one customer and shows contact, orders, payments and quotes.
export default function AdminCustomerDetail() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApiData(`/admin/customers/${id}`);
  const c = data?.customer;

  return (
    <div>
      <BackLink to="/admin/customers">All customers</BackLink>
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {c && (
        <>
          <PageHeader label="Customer" title={c.name} subtitle={`Joined ${formatDate(c.createdAt)}`} />
          <div className="grid items-start gap-6 lg:grid-cols-[1fr_2fr]">
            <section className="card space-y-2 text-sm text-mist-300">
              <h2 className="mb-2 text-lg font-semibold">Contact</h2>
              <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-mist-500" /> {c.email}</p>
              <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-mist-500" /> {formatPhone(c.phone)}</p>
              {c.address?.line1 && <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-mist-500" /> {[c.address.line1, c.address.area, c.address.city].filter(Boolean).join(', ')}</p>}
              {!c.isActive && <Badge tone="red">Account disabled</Badge>}
            </section>

            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Orders ({data.orders.length})</h2>
                {data.orders.length === 0 ? (
                  <p className="mt-3 text-sm text-mist-400">No orders yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/8">
                    {data.orders.map((o) => (
                      <li key={o._id}>
                        <Link to={`/admin/orders/${o.orderId}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <span>
                            <span className="font-display font-semibold text-white">{o.orderId}</span>
                            <span className="block text-sm text-mist-400">{systemName(o)} · {formatPKR(o.totalAmount)} · {formatDate(o.createdAt)}</span>
                          </span>
                          <span className="flex gap-2"><OrderStatusBadge status={o.status} /><PaymentStatusBadge status={o.payment?.status} /></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Payments</h2>
                {data.payments.length === 0 ? (
                  <p className="mt-3 text-sm text-mist-400">No payment activity yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/8">
                    {data.payments.map((p, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <span>
                          <Badge tone={ACTION_TONE[p.action]}>{p.action}</Badge>{' '}
                          <span className="text-white">{p.orderId}</span> · {formatPKR(p.amount)}
                          <span className="block text-xs text-mist-500">{formatDateTime(p.at)}{p.reference ? ` · ref ${p.reference}` : ''}{p.note ? ` · ${p.note}` : ''}</span>
                        </span>
                        {p.proofUrl && <a className="text-xs text-leaf-fg hover:underline" href={p.proofUrl} target="_blank" rel="noreferrer">Screenshot</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">Quotes ({data.quotes.length})</h2>
                {data.quotes.length === 0 ? (
                  <p className="mt-3 text-sm text-mist-400">No saved quotes.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/8">
                    {data.quotes.map((q) => (
                      <li key={q._id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <span>
                          <span className="text-white">{chosenOption(q)?.name}</span> · {formatPKR(chosenOption(q)?.price)}
                          <span className="block text-xs text-mist-500">{formatDate(q.createdAt)} · {q.inputs?.monthlyUnits} units/month · {q.inputs?.acs} AC · {q.inputs?.fans} fans</span>
                        </span>
                        {q.order ? <Badge tone="green">Ordered {q.order.orderId}</Badge> : <Badge tone="orange">Saved</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
