import { Link } from 'react-router';
import { CheckCircle2, CreditCard, WalletCards } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate, formatPKR, systemName } from '../../lib/format.js';
import { Alert, EmptyState, ErrorState, LoadingState, PageHeader, PaymentStatusBadge } from '../../components/ui.jsx';

function BalanceCard({ label, value, hint, tone = 'leaf' }) {
  const colours = tone === 'solar' ? 'from-solar-500/18 to-solar-500/4 ring-solar-500/25' : 'from-leaf-500/18 to-leaf-500/4 ring-leaf-500/25';
  return (
    <div className={`sc-balance-card rounded-2xl bg-linear-to-br p-5 ring-1 ${colours}`}>
      <p className="text-sm text-mist-400">{label}</p>
      <p className="mt-2 font-display text-3xl font-bold text-white">{formatPKR(value)}</p>
      <p className="mt-1 text-xs text-mist-500">{hint}</p>
    </div>
  );
}

export default function Wallet() {
  const { data, error, loading, reload } = useApiData('/customer/wallet');
  const wallet = data?.wallet;

  return (
    <div>
      <PageHeader label="Customer wallet" title="Payments and balances" subtitle="Every verified bank payment updates these balances automatically." />
      {loading && <LoadingState label="Loading wallet…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {wallet && wallet.orders.length === 0 && (
        <EmptyState icon={WalletCards} title="Your wallet is empty" text="Order balances will appear here after you place an order." action={<Link to="/customer/quote" className="btn-primary">Place an order</Link>} />
      )}
      {wallet && wallet.orders.length > 0 && (
        <div className="space-y-6">
          <div className="sc-wallet-summary grid gap-4 md:grid-cols-3">
            <BalanceCard label="Total remaining" value={wallet.totalRemaining} hint="Full outstanding balance across active orders" tone="solar" />
            <BalanceCard label="Advance remaining" value={wallet.advanceRemaining} hint="Must reach zero before pending orders can proceed" />
            <BalanceCard label="Verified payments" value={wallet.totalReceived} hint={`From ${formatPKR(wallet.totalOrderValue)} in active orders`} />
          </div>

          {wallet.settled ? (
            <Alert type="success"><span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> Your wallet balance is zero. All active orders are paid in full.</span></Alert>
          ) : (
            <Alert type="info">Payments are applied to the advance first. After the advance reaches zero, you can continue paying the full order balance here.</Alert>
          )}

          <div className="space-y-4">
            {wallet.orders.map((line) => {
              const order = line.order;
              const waiting = order.payment?.status === 'submitted';
              return (
                <section key={order._id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="font-display text-lg font-semibold text-white">{order.orderId} · {systemName(order)}</p>
                      <p className="mt-1 text-sm text-mist-400">Order total {formatPKR(line.totalAmount)}</p>
                      {order.paymentDueDate && !line.paidInFull && (
                        <p className={`mt-1 text-sm ${line.overdue ? 'font-semibold text-danger-fg' : 'text-mist-400'}`}>{line.overdue ? 'Overdue since' : 'Pay by'} {formatDate(order.paymentDueDate)}</p>
                      )}
                    </div>
                    <PaymentStatusBadge status={order.payment?.status} />
                  </div>
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-white/4 p-3"><p className="text-xs text-mist-500">Received</p><p className="mt-1 font-semibold text-white">{formatPKR(line.receivedAmount)}</p></div>
                    <div className="rounded-xl bg-white/4 p-3"><p className="text-xs text-mist-500">Advance remaining</p><p className="mt-1 font-semibold text-white">{formatPKR(line.advanceRemaining)}</p></div>
                    <div className="rounded-xl bg-white/4 p-3"><p className="text-xs text-mist-500">Total remaining</p><p className="mt-1 font-semibold text-white">{formatPKR(line.totalRemaining)}</p></div>
                  </div>
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <Link to={`/customer/orders/${order.orderId}`} className="btn-ghost">View order</Link>
                    {!line.paidInFull && (waiting ? (
                      <Link to={`/customer/orders/${order.orderId}`} className="btn-primary">Check verification</Link>
                    ) : (
                      <Link to={`/customer/orders/${order.orderId}/payment`} className="btn-primary">
                        <CreditCard className="h-4 w-4" /> {line.advanceRemaining > 0 ? `Pay advance ${formatPKR(line.nextPaymentAmount)}` : `Pay balance ${formatPKR(line.nextPaymentAmount)}`}
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
