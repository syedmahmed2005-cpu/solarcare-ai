// Customer interface warranty (/customer/warranty): each warranty with its equipment, start and
// end dates, days left and status, and a link to the printable warranty.
import { Link } from 'react-router';
import { Printer, ShieldCheck } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { daysLeftText, formatDate, systemName } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

// List of the customer's warranties.
export default function CustomerWarranty() {
  const { data, error, loading, reload } = useApiData('/customer/warranties');

  return (
    <div>
      <PageHeader label="Warranty" title="Your warranties" subtitle="Your warranty starts automatically on the day your installation is completed." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.warranties.length === 0 && (
        <EmptyState icon={ShieldCheck} title="No warranty yet" text="Your warranty appears here as soon as your installation is completed." action={<Link to="/customer/orders" className="btn-ghost">View my orders</Link>} />
      )}
      <div className="space-y-5">
        {data?.warranties.map((w) => (
          <section key={w._id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold">{systemName(w.order)}</h2>
                  {w.status === 'active' ? <Badge tone="green">Active</Badge> : <Badge tone="red">{w.status === 'void' ? 'Void' : 'Expired'}</Badge>}
                </div>
                <p className="mt-1 text-sm text-mist-400">
                  Order {w.order?.orderId} · from {formatDate(w.startDate)} to {formatDate(w.endDate)} · {daysLeftText(w.daysLeft)}
                </p>
              </div>
              <Link to={`/customer/warranty/${w._id}/print`} className="btn-ghost">
                <Printer className="h-4 w-4" /> Printable warranty
              </Link>
            </div>
            <div className="sc-mobile-table mt-5 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-mist-500">
                  <tr>
                    <th className="py-2 pr-4">Equipment</th>
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4">Until</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {w.equipment.map((e) => (
                    <tr key={e.item}>
                      <td data-label="Equipment" className="py-2.5 pr-4">
                        <span className="font-medium text-white">{e.item}</span>
                        <span className="block text-xs text-mist-400">{e.model}</span>
                      </td>
                      <td data-label="Period" className="py-2.5 pr-4 text-mist-300">{e.warrantyYears} year{e.warrantyYears === 1 ? '' : 's'}</td>
                      <td data-label="Until" className="py-2.5 pr-4 text-mist-300">{formatDate(e.endDate)}</td>
                      <td data-label="Status" className="py-2.5">
                        {e.status === 'active' ? <Badge tone="green">{daysLeftText(e.daysLeft)}</Badge> : <Badge tone="red">Ended</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
