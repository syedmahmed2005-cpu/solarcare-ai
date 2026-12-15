// Customer interface "Quote & Order" (/customer/quote): saved quotes with details and a
// "Place order" button. Also saves a guest's pending estimate right after login.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Calculator, FileText, PackageOpen, ShoppingCart } from 'lucide-react';
import { api } from '../../lib/api.js';
import { takePendingQuote } from '../../lib/pendingQuote.js';
import { chosenOption, formatDate, formatPKR, PROPERTY_LABELS } from '../../lib/format.js';
import EstimateResult from '../../components/EstimateResult.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';

// One shared request for a guest's pending quote, so React's development double-mount
// (StrictMode) neither saves it twice nor loses the result.
let pendingSave = null;

// "Quote & Order": saved quotes, and the place to continue a guest's estimate after login.
export default function QuotePage() {
  const [params, setParams] = useSearchParams();
  const [quotes, setQuotes] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [expanded, setExpanded] = useState(params.get('saved'));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // A guest pressed "Save quote" before logging in: save it now (once).
        const pending = takePendingQuote();
        if (pending) pendingSave = api('/customer/quotes', { method: 'POST', body: pending });
        if (pendingSave) {
          try {
            const saved = await pendingSave;
            if (cancelled) return;
            setNotice({ type: 'success', text: 'Your estimate has been saved to your account.' });
            setExpanded(saved.quote._id);
          } catch (err) {
            if (cancelled) return;
            setNotice({ type: 'error', text: `Your estimate could not be saved: ${err.message}` });
          }
          pendingSave = null;
        } else if (params.get('saved')) {
          setNotice({ type: 'success', text: 'Quote saved. You can place your order now.' });
        }
        const data = await api('/customer/quotes');
        if (!cancelled) setQuotes(data.quotes);
      } catch (err) {
        if (!cancelled) setError(err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once on mount; params are read only for the initial message.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = () => {
    setNotice(null);
    if (params.get('saved')) setParams({}, { replace: true });
  };

  return (
    <div>
      <PageHeader
        label="Quote & Order"
        title="Your saved quotes"
        subtitle="Turn a saved quote into an order, or order a standard package directly."
        actions={
          <>
            <Link to="/estimate" className="btn-primary">
              <Calculator className="h-4 w-4" /> New estimate
            </Link>
            <Link to="/packages" className="btn-ghost">
              <PackageOpen className="h-4 w-4" /> Browse packages
            </Link>
          </>
        }
      />

      {notice && (
        <div className="mb-6">
          <Alert type={notice.type}>
            {notice.text}{' '}
            <button onClick={dismiss} className="font-semibold underline underline-offset-2">Dismiss</button>
          </Alert>
        </div>
      )}
      {error && <ErrorState error={error} />}
      {!quotes && !error && <LoadingState label="Loading your quotes…" />}
      {quotes?.length === 0 && (
        <EmptyState
          icon={FileText}
          title="No saved quotes yet"
          text="Use the Smart Requirement Form to get a recommended system, then save it here."
          action={<Link to="/estimate" className="btn-primary">Get an estimate</Link>}
        />
      )}

      <div className="space-y-4">
        {quotes?.map((q) => {
          const open = expanded === q._id;
          const ordered = q.status === 'ordered';
          const awaitingAdvance = !ordered && Boolean(q.order);
          const choice = chosenOption(q);
          return (
            <div key={q._id} className={`sc-quote-card card ${open ? 'ring-1 ring-leaf-500/40' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">
                      {choice?.name} <span className="text-mist-400">({choice?.capacityKw} kW)</span>
                    </h2>
                    {ordered ? <Badge tone="green">Ordered</Badge> : awaitingAdvance ? <Badge tone="sky">Awaiting advance</Badge> : <Badge tone="orange">Saved</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-mist-400">
                    {formatDate(q.createdAt)} · {PROPERTY_LABELS[q.inputs?.propertyType] || 'Property'} · {q.inputs?.monthlyUnits} units/month ·{' '}
                    {q.inputs?.acs} AC · {q.inputs?.fans} fans
                  </p>
                </div>
                <div className="sc-quote-actions flex flex-wrap items-center gap-3">
                  <span className="font-display text-xl font-bold text-white">{formatPKR(choice?.price)}</span>
                  <button className="btn-ghost" onClick={() => setExpanded(open ? null : q._id)}>
                    {open ? 'Hide details' : 'Details'}
                  </button>
                  {ordered ? (
                    <Link to={`/customer/orders/${q.order?.orderId}`} className="btn-ghost">
                      View order {q.order?.orderId}
                    </Link>
                  ) : awaitingAdvance ? (
                    <Link to={`/customer/orders/${q.order?.orderId}/payment`} className="btn-primary">
                      Continue advance payment
                    </Link>
                  ) : (
                    <Link to={`/customer/orders/new?quote=${q._id}`} className="btn-primary">
                      <ShoppingCart className="h-4 w-4" /> Place order
                    </Link>
                  )}
                </div>
              </div>
              {open && (
                <div className="mt-6">
                  <EstimateResult result={q.result} selectedKey={choice?.key} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
