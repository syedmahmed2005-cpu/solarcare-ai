// Admin warranty register (/admin/warranties): status and expiry filters, customer/order
// search, and expandable equipment coverage generated from completed installations.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronDown, ChevronUp, Search, ShieldCheck } from 'lucide-react';
import { daysLeftText, formatDate, systemName } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

const TABS = ['', 'active', 'expiring', 'expired', 'void'];
const LABELS = { active: 'Active', expiring: 'Expiring soon', expired: 'Expired', void: 'Void' };

// Lists warranty records and keeps status/search filters in the URL.
export default function AdminWarranties() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const q = params.get('q') || '';
  const [search, setSearch] = useState(q);
  const [expanded, setExpanded] = useState(null);

  const query = new URLSearchParams(Object.entries({ status, q }).filter(([, value]) => value)).toString();
  const { data, error, loading, reload } = useApiData(`/admin/warranties${query ? `?${query}` : ''}`);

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
        label="Warranties"
        title="Warranty register"
        subtitle="Coverage is activated automatically when an installation is completed. Expiring soon means within 90 days."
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
            {tab ? LABELS[tab] : 'All'} <span className="text-mist-500">{tab ? data?.counts?.[tab] || 0 : data?.total || 0}</span>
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
          placeholder="Search customer, order ID or equipment…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search warranties"
        />
      </form>

      {loading && <LoadingState label="Loading warranties…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.warranties.length === 0 && <EmptyState icon={ShieldCheck} title="No warranties match" text="Try another status or search." />}

      {data?.warranties.length > 0 && (
        <div className="sc-mobile-table sc-warranty-table card overflow-x-auto p-0">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-5 py-3 font-semibold">Order / system</th>
                <th className="px-5 py-3 font-semibold">Started</th>
                <th className="px-5 py-3 font-semibold">Overall coverage</th>
                <th className="px-5 py-3 font-semibold">Equipment</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {data.warranties.map((warranty) => (
                <WarrantyRows
                  key={warranty._id}
                  warranty={warranty}
                  open={expanded === warranty._id}
                  onToggle={() => setExpanded(expanded === warranty._id ? null : warranty._id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// One warranty row and the equipment-level coverage shown below it.
function WarrantyRows({ warranty, open, onToggle }) {
  const statusTone = warranty.status === 'active' ? 'green' : 'red';
  const statusText = warranty.status === 'active' ? daysLeftText(warranty.daysLeft) : warranty.status === 'void' ? 'Void' : 'Expired';
  return (
    <>
      <tr className="transition hover:bg-white/3">
        <td data-label="Customer" className="px-5 py-3.5">
          <Link to={`/admin/customers/${warranty.customer?._id}`} className="sc-tap font-semibold text-white hover:text-leaf-fg">
            {warranty.customer?.name || 'Unknown customer'}
          </Link>
          <span className="block text-xs text-mist-500">{warranty.customer?.email}</span>
        </td>
        <td data-label="Order / system" className="px-5 py-3.5">
          <Link to={`/admin/orders/${warranty.order?.orderId}`} className="sc-tap font-display font-semibold text-white hover:text-leaf-fg">
            {warranty.order?.orderId || '—'}
          </Link>
          <span className="block text-xs text-mist-500">{systemName(warranty.order)}</span>
        </td>
        <td data-label="Started" className="px-5 py-3.5 text-mist-300">{formatDate(warranty.startDate)}</td>
        <td data-label="Overall coverage" className="px-5 py-3.5 text-mist-300">
          {formatDate(warranty.endDate)}
          <span className="block text-xs text-mist-500">Longest equipment coverage</span>
        </td>
        <td data-label="Equipment" className="px-5 py-3.5 text-mist-300">{warranty.equipment?.length || 0} items</td>
        <td data-label="Status" className="px-5 py-3.5"><Badge tone={statusTone}>{statusText}</Badge></td>
        <td data-label="Details" className="px-5 py-3.5 text-right">
          <button className="btn-ghost px-3 py-2" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} warranty details`}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="sc-table-detail-row">
          <td colSpan={7} className="sc-table-detail bg-white/3 px-5 py-5">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-mist-500">
                  <tr>
                    <th className="pb-2 pr-4">Equipment</th>
                    <th className="pb-2 pr-4">Model / specification</th>
                    <th className="pb-2 pr-4">Period</th>
                    <th className="pb-2 pr-4">Valid until</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {(warranty.equipment || []).map((equipment) => (
                    <tr key={`${equipment.item}-${equipment.model}`}>
                      <td className="py-2.5 pr-4 font-medium text-white">{equipment.item}</td>
                      <td className="py-2.5 pr-4 text-mist-300">{equipment.model || '—'}</td>
                      <td className="py-2.5 pr-4 text-mist-300">{equipment.warrantyYears} year{equipment.warrantyYears === 1 ? '' : 's'}</td>
                      <td className="py-2.5 pr-4 text-mist-300">{formatDate(equipment.endDate)}</td>
                      <td className="py-2.5">
                        <Badge tone={equipment.status === 'active' ? 'green' : 'red'}>
                          {equipment.status === 'active' ? daysLeftText(equipment.daysLeft) : 'Ended'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
