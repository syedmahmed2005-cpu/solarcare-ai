// Admin interface tickets (/admin/tickets): all complaints with filters for status, priority,
// safety and overdue (open or in review longer than the ticketOverdueHours setting).
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Clock, LifeBuoy, Search, ShieldAlert } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDateTime, TICKET_STEPS } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader, TicketStatusBadge } from '../../components/ui.jsx';

// Filter bar and ticket table.
export default function AdminTickets() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const query = params.toString();
  const { data, error, loading, reload } = useApiData(`/admin/tickets${query ? `?${query}` : ''}`);

  // Sets or clears one filter in the URL.
  const setFilter = (name, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  };
  const toggle = (name) => setFilter(name, params.get(name) === '1' ? '' : '1');

  return (
    <div>
      <PageHeader label="Support" title="Tickets" subtitle="Complaints from customers (and later the chatbot). Safety and overdue tickets need attention first." />

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
        <select className="input w-44" value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {TICKET_STEPS.map((s) => (
            <option key={s.key} value={s.key}>{s.label}{data?.counts?.[s.key] ? ` (${data.counts[s.key]})` : ''}</option>
          ))}
        </select>
        <select className="input w-40" value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)} aria-label="Priority">
          <option value="">Any priority</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
        </select>
        <button className={`rounded-lg px-3 py-2 text-sm font-semibold ring-1 ${params.get('safety') === '1' ? 'bg-red-500/15 text-danger-fg ring-red-500/40' : 'text-mist-400 ring-white/10'}`} onClick={() => toggle('safety')}>
          <ShieldAlert className="mr-1 inline h-4 w-4" /> Safety only
        </button>
        <button className={`rounded-lg px-3 py-2 text-sm font-semibold ring-1 ${params.get('overdue') === '1' ? 'bg-solar-500/15 text-solar-fg ring-solar-500/40' : 'text-mist-400 ring-white/10'}`} onClick={() => toggle('overdue')}>
          <Clock className="mr-1 inline h-4 w-4" /> Overdue{data ? ` (${data.overdueCount})` : ''}
        </button>
        <form onSubmit={(e) => { e.preventDefault(); setFilter('q', q.trim()); }} className="flex min-w-56 flex-1 gap-2">
          <input className="input" placeholder="Ticket ID or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <button className="btn-ghost px-3" aria-label="Search"><Search className="h-4 w-4" /></button>
        </form>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.tickets.length === 0 && <EmptyState icon={LifeBuoy} title="No tickets match" text="Change the filters to see more." />}
      {data?.tickets.length > 0 && (
        <div className="sc-mobile-table card overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3">Ticket</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Problem</th>
                <th className="px-5 py-3">Opened</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {data.tickets.map((t) => (
                <tr key={t._id} className="hover:bg-white/5">
                  <td data-label="Ticket" className="px-5 py-3.5">
                    <Link to={`/admin/tickets/${t.ticketId}`} className="sc-tap font-semibold text-leaf-fg hover:underline">{t.ticketId}</Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {t.safetyRelated && <Badge tone="red">Safety</Badge>}
                      {t.priority === 'high' && !t.safetyRelated && <Badge tone="orange">High</Badge>}
                      {t.overdue && <Badge tone="orange">Overdue</Badge>}
                    </div>
                  </td>
                  <td data-label="Customer" className="px-5 py-3.5 text-mist-200">
                    {t.customer?.name}
                    <span className="block text-xs text-mist-500">{t.order?.orderId || 'Not a SolarCare installation'}</span>
                  </td>
                  <td data-label="Problem" className="max-w-xs px-5 py-3.5 text-mist-300">
                    <span className="font-medium text-white">{t.categoryLabel}</span>
                    <span className="block truncate text-xs text-mist-500">{t.aiSummary || t.description}</span>
                  </td>
                  <td data-label="Opened" className="px-5 py-3.5 text-mist-400">{formatDateTime(t.createdAt)}</td>
                  <td data-label="Status" className="px-5 py-3.5"><TicketStatusBadge status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
