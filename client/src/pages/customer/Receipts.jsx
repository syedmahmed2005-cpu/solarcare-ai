// Customer interface receipts (/customer/receipts): cumulative payment receipts (RC-) issued
// after the first verified amount and installation receipts (IR-) issued on completion, each with a
// printable view.
import { Link } from 'react-router';
import { Printer, Receipt } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate, formatPKR } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

// List of receipts, newest first.
export default function CustomerReceipts() {
  const { data, error, loading, reload } = useApiData('/customer/receipts');

  return (
    <div>
      <PageHeader label="Receipts" title="Your receipts" subtitle="Verified payment receipts and installation receipts with your equipment and warranty." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.receipts.length === 0 && (
        <EmptyState icon={Receipt} title="No receipts yet" text="A receipt appears after your first payment is verified, and an installation receipt appears when your system is installed." />
      )}
      <div className="space-y-3">
        {data?.receipts.map((r) => (
          <div key={r.receiptNo} className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-semibold text-white">{r.receiptNo}</span>
                {r.type === 'payment' ? <Badge tone="sky">Verified payment</Badge> : <Badge tone="green">Installation</Badge>}
              </div>
              <p className="mt-1 text-sm text-mist-400">
                {r.orderId} · {r.system} · {formatDate(r.date)}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className="font-display text-lg font-bold text-white">{formatPKR(r.amount)}</span>
              <Link to={`/customer/receipts/${r.receiptNo}/print`} className="btn-ghost">
                <Printer className="h-4 w-4" /> View / print
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
