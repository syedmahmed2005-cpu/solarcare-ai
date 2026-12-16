// Admin quotations page (/admin/quotations): filters saved estimates, searches by
// customer or location, and expands each quote's requirements and selected design.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronDown, ChevronUp, FileText, Search } from 'lucide-react';
import { chosenOption, formatDate, formatPKR, PROPERTY_LABELS } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

const TABS = ['', 'saved', 'payment_pending', 'ordered'];
const STATUS_LABELS = { draft: 'Draft', saved: 'Saved', payment_pending: 'Awaiting advance', ordered: 'Ordered' };
const STATUS_TONES = { draft: 'gray', saved: 'orange', payment_pending: 'sky', ordered: 'green' };

// Lists quotations and keeps the active filters in the URL for shareable admin views.
export default function AdminQuotations() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const q = params.get('q') || '';
  const [search, setSearch] = useState(q);
  const [expanded, setExpanded] = useState(null);

  const query = new URLSearchParams(Object.entries({ status, q }).filter(([, value]) => value)).toString();
  const { data, error, loading, reload } = useApiData(`/admin/quotes${query ? `?${query}` : ''}`);
  const counts = data?.counts || {};
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
    setExpanded(null);
  };

  return (
    <div>
      <PageHeader
        label="Quotations"
        title="Customer quotations"
        subtitle="Review saved solar estimates, customer requirements and the design selected for an order."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab || 'all'}
            onClick={() => setParam('status', tab)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition ${
              status === tab ? 'bg-leaf-500/15 text-leaf-fg ring-leaf-500/40' : 'text-mist-400 ring-white/10 hover:text-white'
            }`}
          >
            {tab ? STATUS_LABELS[tab] : 'All'} <span className="text-mist-500">{tab ? counts[tab] || 0 : total}</span>
          </button>
        ))}
      </div>

      <form
        className="relative mb-6"
        onSubmit={(event) => {
          event.preventDefault();
          setParam('q', search.trim());
        }}
      >
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
        <input
          className="input pl-10"
          placeholder="Search customer name, email, phone or location…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search quotations"
        />
      </form>

      {loading && <LoadingState label="Loading quotations…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.quotes.length === 0 && <EmptyState icon={FileText} title="No quotations match" text="Try another status or search." />}

      {data?.quotes.length > 0 && (
        <div className="sc-mobile-table sc-quotation-table card overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-5 py-3 font-semibold">Selected design</th>
                <th className="px-5 py-3 font-semibold">Requirements</th>
                <th className="px-5 py-3 font-semibold">Price</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {data.quotes.map((quote) => {
                const option = chosenOption(quote);
                const open = expanded === quote._id;
                return (
                  <QuoteRows
                    key={quote._id}
                    quote={quote}
                    option={option}
                    open={open}
                    onToggle={() => setExpanded(open ? null : quote._id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// One table row plus its expandable requirement and design summary.
function QuoteRows({ quote, option, open, onToggle }) {
  const inputs = quote.inputs || {};
  return (
    <>
      <tr className="transition hover:bg-white/3">
        <td data-label="Date" className="px-5 py-3.5 text-mist-300">{formatDate(quote.createdAt)}</td>
        <td data-label="Customer" className="px-5 py-3.5">
          {quote.customer ? (
            <Link to={`/admin/customers/${quote.customer._id}`} className="sc-tap font-semibold text-white hover:text-leaf-fg">
              {quote.customer.name}
            </Link>
          ) : (
            <span className="text-mist-400">Guest estimate</span>
          )}
          <span className="block text-xs text-mist-500">{quote.customer?.email || inputs.location || 'No contact saved'}</span>
        </td>
        <td data-label="Selected design" className="px-5 py-3.5">
          <span className="font-semibold text-white">{option?.name || 'Legacy estimate'}</span>
          <span className="block text-xs text-mist-500">{option?.inverterLabel || `${option?.capacityKw || 0} kW`}</span>
        </td>
        <td data-label="Requirements" className="px-5 py-3.5 text-mist-300">
          {inputs.monthlyUnits || 0} units/month
          <span className="block text-xs text-mist-500">{PROPERTY_LABELS[inputs.propertyType] || 'Property'} · {inputs.location || 'Location not given'}</span>
        </td>
        <td data-label="Price" className="px-5 py-3.5 font-semibold text-white">{formatPKR(option?.price)}</td>
        <td data-label="Status" className="px-5 py-3.5">
          {quote.order ? (
            <Link to={`/admin/orders/${quote.order.orderId}`} className="sc-tap">
              <Badge tone={STATUS_TONES[quote.status]}>{STATUS_LABELS[quote.status] || quote.status} · {quote.order.orderId}</Badge>
            </Link>
          ) : (
            <Badge tone={STATUS_TONES[quote.status]}>{STATUS_LABELS[quote.status] || quote.status}</Badge>
          )}
        </td>
        <td data-label="Details" className="px-5 py-3.5 text-right">
          <button className="btn-ghost px-3 py-2" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} quotation details`}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="sc-table-detail-row">
          <td colSpan={7} className="sc-table-detail bg-white/3 px-5 py-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <section>
                <h3 className="label-caps">Customer requirements</h3>
                <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
                  <Detail label="Property" value={PROPERTY_LABELS[inputs.propertyType] || '—'} />
                  <Detail label="Location" value={inputs.location || '—'} />
                  <Detail label="Monthly usage" value={`${inputs.monthlyUnits || 0} units`} />
                  <Detail label="Roof area" value={inputs.roofAreaSqft ? `${inputs.roofAreaSqft} sq ft` : 'Not given'} />
                  <Detail label="Appliances" value={`${inputs.acs || 0} AC · ${inputs.fans || 0} fans`} />
                  <Detail label="Budget" value={inputs.budget ? formatPKR(inputs.budget) : 'Not given'} />
                </dl>
              </section>
              <section>
                <h3 className="label-caps">Selected design</h3>
                <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
                  <Detail label="System" value={option?.name || '—'} />
                  <Detail label="Panels" value={option?.panelCount ? `${option.panelCount} × ${option.panelWatts} W` : '—'} />
                  <Detail label="Inverter" value={option?.inverterLabel || '—'} />
                  <Detail label="Coverage" value={option?.coveragePercent ? `${option.coveragePercent}%` : '—'} />
                  <Detail label="Monthly generation" value={option?.monthlyGeneration ? `${Math.round(option.monthlyGeneration)} units` : '—'} />
                  <Detail label="Estimated price" value={formatPKR(option?.price)} />
                </dl>
              </section>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// Compact label/value pair inside an expanded quotation row.
function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-mist-500">{label}</dt>
      <dd className="mt-0.5 text-white">{value}</dd>
    </div>
  );
}
