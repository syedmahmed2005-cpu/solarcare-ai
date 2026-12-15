// Customer interface "Support Tickets" (/customer/tickets): the customer's complaints with
// status, and a button to report a new problem.
import { Link } from 'react-router';
import { LifeBuoy, Plus, ShieldAlert } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate, formatPKR, TICKET_CATEGORY_LABELS } from '../../lib/format.js';
import { Alert, Badge, EmptyState, ErrorState, LoadingState, PageHeader, TicketStatusBadge } from '../../components/ui.jsx';

// List of the customer's tickets, newest first.
export default function CustomerTickets() {
  const { data, error, loading, reload } = useApiData('/customer/tickets');
  const wallet = useApiData('/customer/wallet');
  const complaintsBlocked = wallet.data?.wallet && !wallet.data.wallet.settled;

  return (
    <div>
      <PageHeader
        label="Support"
        title="Your support tickets"
        subtitle="Report a problem with your system and follow it until it is resolved."
        actions={
          complaintsBlocked
            ? <Link to="/customer/wallet" className="btn-primary">Clear wallet balance</Link>
            : <Link to="/customer/tickets/new" className="btn-primary"><Plus className="h-4 w-4" /> Report a problem</Link>
        }
      />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {complaintsBlocked && (
        <Alert type="info" className="mb-6">Clear your wallet balance of {formatPKR(wallet.data.wallet.totalRemaining)} before submitting a new complaint. If there are sparks, smoke, a burning smell or an electric shock, <Link to="/customer/tickets/new" className="font-semibold underline">report the safety problem now</Link>.</Alert>
      )}
      {data?.tickets.length === 0 && (
        <EmptyState
          icon={LifeBuoy}
          title="No tickets yet"
          text="If something is wrong with your solar system, report it here and our team will help."
          action={complaintsBlocked ? <Link to="/customer/wallet" className="btn-primary">Open wallet</Link> : <Link to="/customer/tickets/new" className="btn-primary">Report a problem</Link>}
        />
      )}
      <div className="space-y-3">
        {data?.tickets.map((t) => (
          <Link key={t._id} to={`/customer/tickets/${t.ticketId}`} className="card flex flex-col gap-3 p-5 transition hover:ring-1 hover:ring-leaf-500/40 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-semibold text-white">{t.ticketId}</span>
                <span className="text-sm text-mist-300">{TICKET_CATEGORY_LABELS[t.category]}</span>
                {t.safetyRelated && (
                  <Badge tone="red">
                    <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Safety
                  </Badge>
                )}
              </div>
              <p className="mt-1 truncate text-sm text-mist-400">{t.description}</p>
              <p className="mt-1 text-xs text-mist-500">
                {t.order?.orderId || 'System not installed by SolarCare'} · opened {formatDate(t.createdAt)}
              </p>
            </div>
            <TicketStatusBadge status={t.status} />
          </Link>
        ))}
      </div>
    </div>
  );
}
