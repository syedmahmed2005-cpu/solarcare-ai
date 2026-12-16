// Customer interface service history (/customer/service-history): per order, the installation
// and every service visit with technician, date, work done and photos.
import { Link } from 'react-router';
import { History, Wrench, Zap } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

// Orders with their installation and visit records, newest first.
export default function CustomerServiceHistory() {
  const { data, error, loading, reload } = useApiData('/customer/service-history');

  return (
    <div>
      <PageHeader label="Service history" title="Your system's service record" subtitle="Every installation and technician visit, with what was done." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.history.length === 0 && <EmptyState icon={History} title="No service records yet" text="Records appear after your installation and after each technician visit." />}
      <div className="space-y-6">
        {data?.history.map((o) => (
          <section key={o.orderId} className="card">
            <h2 className="text-lg font-semibold">
              {o.system} <span className="text-sm font-normal text-mist-400">· {o.orderId}</span>
            </h2>
            <ol className="mt-5 space-y-5 border-l border-white/10 pl-5">
              {o.records.map((r, i) => (
                <li key={i} className="relative">
                  <span className={`absolute -left-[1.85rem] top-0.5 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-navy-800 ${r.type === 'installation' ? 'bg-leaf-500/20 text-leaf-fg' : 'bg-solar-500/20 text-solar-fg'}`}>
                    {r.type === 'installation' ? <Zap className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                  </span>
                  <p className="font-semibold text-white">{r.title}</p>
                  <p className="text-xs text-mist-500">
                    {formatDate(r.date)} · {r.technician || 'SolarCare technician'}
                    {r.ticketId && (
                      <>
                        {' · '}
                        <Link to={`/customer/tickets/${r.ticketId}`} className="sc-tap text-leaf-fg hover:underline">{r.ticketId}</Link>
                      </>
                    )}
                    {r.receiptNo && (
                      <>
                        {' · '}
                        <Link to={`/customer/receipts/${r.receiptNo}/print`} className="sc-tap text-leaf-fg hover:underline">{r.receiptNo}</Link>
                      </>
                    )}
                  </p>
                  {r.workDone && <p className="mt-1.5 whitespace-pre-line text-sm text-mist-300">{r.workDone}</p>}
                  {r.photos?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.photos.map((url) => (
                        <a key={url} href={url} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-lg ring-1 ring-white/10">
                          <img src={url} alt="Work photo" className="h-full w-full object-cover" loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
