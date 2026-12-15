// Admin interface scheduling page (/admin/scheduling): paid orders waiting for a date
// and the list of scheduled installations.
import { Link } from 'react-router';
import { CalendarClock, CalendarCheck, ArrowRight } from 'lucide-react';
import { formatDate, formatDateTime, systemName } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Orders to schedule and installations already scheduled.
export default function AdminScheduling() {
  const waiting = useApiData('/admin/orders?status=payment_verified');
  const scheduled = useApiData('/admin/orders?status=scheduled');

  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          label="Scheduling"
          title="Orders to schedule"
          subtitle="Paid orders waiting for an installation date. Open one to see stock and the suggested technicians."
        />
        <ol className="mb-5 grid grid-cols-3 overflow-hidden rounded-xl border border-white/10 bg-navy-950/25 text-xs">
          {['Confirm stock', 'Choose technician', 'Set date & time'].map((step, index) => (
            <li key={step} className={`flex items-center gap-2 px-3 py-3 text-mist-300 ${index ? 'border-l border-white/8' : ''}`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-leaf-500/12 font-bold text-leaf-fg">{index + 1}</span>
              <span className="hidden sm:inline">{step}</span><span className="sm:hidden">{step.split(' ')[0]}</span>
            </li>
          ))}
        </ol>
        {waiting.loading && <LoadingState />}
        {waiting.error && <ErrorState error={waiting.error} onRetry={waiting.reload} />}
        {waiting.data?.orders.length === 0 && <EmptyState icon={CalendarClock} title="Nothing to schedule" text="Orders appear here once their advance payment is verified." />}
        <div className="space-y-3">
          {waiting.data?.orders.map((o) => (
            <Link key={o._id} to={`/admin/orders/${o.orderId}#schedule`} className="card flex flex-wrap items-center justify-between gap-4 p-5 transition hover:ring-1 hover:ring-leaf-500/40">
              <div>
                <p className="font-display font-semibold text-white">{o.orderId} · {systemName(o)}</p>
                <p className="text-sm text-mist-400">{o.customer?.name} · {o.address?.area}, {o.address?.city} · preferred {formatDate(o.preferredDate)}</p>
              </div>
              <span className="btn-primary">Schedule <ArrowRight className="h-4 w-4" /></span>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-lg font-semibold">Scheduled installations</h2>
        {scheduled.data?.orders.length === 0 && <EmptyState icon={CalendarCheck} title="No installations scheduled" />}
        <div className="space-y-3">
          {scheduled.data?.orders
            .slice()
            .sort((a, b) => new Date(a.installation?.scheduledAt) - new Date(b.installation?.scheduledAt))
            .map((o) => (
              <Link key={o._id} to={`/admin/orders/${o.orderId}`} className="card flex flex-wrap items-center justify-between gap-4 p-5 transition hover:ring-1 hover:ring-leaf-500/40">
                <div>
                  <p className="font-display font-semibold text-white">{formatDateTime(o.installation?.scheduledAt)}</p>
                  <p className="text-sm text-mist-400">{o.orderId} · {o.customer?.name} · {o.address?.area}</p>
                </div>
                <span className="text-sm text-mist-300">{o.installation?.technician?.name}</span>
              </Link>
            ))}
        </div>
      </div>
    </div>
  );
}
