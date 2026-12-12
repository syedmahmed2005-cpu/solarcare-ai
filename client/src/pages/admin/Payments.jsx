// Admin interface payment verification queue (/admin/payments): proofs waiting for a
// decision and rejected proofs waiting for the customer to resubmit.
import { Link } from 'react-router';
import { CreditCard } from 'lucide-react';
import { formatDateTime, formatPKR, systemName } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, PaymentStatusBadge } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// One payment proof with thumbnail, amount and reference.
function ProofCard({ o }) {
  const queued = (o.paymentReviews || []).find((review) => review.status === 'pending');
  const proof = queued || o.payment || {};
  return (
    <Link to={`/admin/orders/${o.orderId}`} className="card flex gap-4 p-4 transition hover:ring-1 hover:ring-leaf-500/40">
      {proof.proofUrl ? (
        <img src={proof.proofUrl} alt={`Payment proof for ${o.orderId}`} className="h-24 w-24 shrink-0 rounded-lg border border-white/10 bg-white object-cover" />
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-navy-950/60 text-mist-500"><CreditCard /></div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display font-semibold text-white">{o.orderId}</p>
          <PaymentStatusBadge status={queued ? 'submitted' : o.payment?.status} />
        </div>
        <p className="text-sm text-mist-300">{o.customer?.name} · {systemName(o)}</p>
        <p className="mt-1 text-sm text-white">
          Submitted {formatPKR(proof.amount ?? o.advanceAmount)}
          <span className="text-mist-500"> · already received {formatPKR(o.payment?.receivedAmount || 0)} · remaining {formatPKR(Math.max(0, o.advanceAmount - (o.payment?.receivedAmount || 0)))}</span>
        </p>
        <p className="text-xs text-mist-500">Submitted {formatDateTime(proof.submittedAt)}</p>
        {o.payment?.status === 'rejected' && <p className="mt-1 text-xs text-danger-fg">Rejected: {o.payment.rejectReason}</p>}
      </div>
    </Link>
  );
}

// Proofs waiting for verification and rejected proofs.
export default function AdminPayments() {
  const waiting = useApiData('/admin/orders?payment=submitted');
  const rejected = useApiData('/admin/orders?payment=rejected');

  return (
    <div className="space-y-10">
      <div>
        <PageHeader label="Payment verification" title="Payment proofs" subtitle="Payments without one unique recent Meezan email match stay here for manual approval." />
        {waiting.loading && <LoadingState />}
        {waiting.error && <ErrorState error={waiting.error} onRetry={waiting.reload} />}
        {waiting.data?.orders.length === 0 && <EmptyState icon={CreditCard} title="All caught up" text="No payment proofs are waiting for verification." />}
        <div className="grid gap-4 lg:grid-cols-2">
          {waiting.data?.orders.map((o) => <ProofCard key={o._id} o={o} />)}
        </div>
      </div>

      {rejected.data?.orders.length > 0 && (
        <div>
          <h2 className="mb-4 text-lg font-semibold">Rejected — waiting for the customer to resubmit</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {rejected.data.orders.map((o) => <ProofCard key={o._id} o={o} />)}
          </div>
        </div>
      )}
    </div>
  );
}
