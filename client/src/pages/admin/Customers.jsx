// Admin interface customers list (/admin/customers) with search, order count, order value
// and advance received.
import { useState } from 'react';
import { Link } from 'react-router';
import { Search, Users } from 'lucide-react';
import { formatDate, formatPKR, formatPhone } from '../../lib/format.js';
import { PageHeader, LoadingState, ErrorState, EmptyState } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

// Customer table with a search box.
export default function AdminCustomers() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useApiData(`/admin/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`);

  return (
    <div>
      <PageHeader label="Customers" title="Customers" subtitle="Everyone who has registered, with their orders and payments." />
      <form
        className="relative mb-6"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim());
        }}
      >
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
        <input className="input pl-10" placeholder="Search name, email or phone… (press Enter)" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search customers" />
      </form>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.customers.length === 0 && <EmptyState icon={Users} title="No customers found" />}
      {data?.customers.length > 0 && (
        <div className="sc-mobile-table card overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-5 py-3 font-semibold">Phone</th>
                <th className="px-5 py-3 text-right font-semibold">Orders</th>
                <th className="px-5 py-3 text-right font-semibold">Order value</th>
                <th className="px-5 py-3 text-right font-semibold">Advance received</th>
                <th className="px-5 py-3 font-semibold">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {data.customers.map((c) => (
                <tr key={c._id} className="hover:bg-white/3">
                  <td data-label="Customer" className="px-5 py-3">
                    <Link to={`/admin/customers/${c._id}`} className="sc-tap font-medium text-white hover:text-leaf-fg">{c.name}</Link>
                    <span className="block text-xs text-mist-500">{c.email}</span>
                  </td>
                  <td data-label="Phone" className="px-5 py-3 text-mist-300">{formatPhone(c.phone)}</td>
                  <td data-label="Orders" className="px-5 py-3 text-right text-white">{c.orders}</td>
                  <td data-label="Order value" className="px-5 py-3 text-right text-mist-300">{formatPKR(c.totalValue)}</td>
                  <td data-label="Advance received" className="px-5 py-3 text-right text-mist-300">{formatPKR(c.paid)}</td>
                  <td data-label="Joined" className="px-5 py-3 text-mist-400">{formatDate(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
