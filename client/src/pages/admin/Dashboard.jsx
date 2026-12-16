// Admin interface dashboard (/admin): operational queues plus live sales, ticket,
// technician workload and customer satisfaction analytics from MongoDB.
import { Link } from 'react-router';
import { ShoppingCart, CreditCard, CalendarCheck, CalendarClock, LifeBuoy, Boxes, ArrowRight, TriangleAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatDateTime, formatPKR, systemName } from '../../lib/format.js';
import { LoadingState, ErrorState, StatCard } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

const CHART = {
  green: '#22c55e',
  orange: '#f59e0b',
  sky: '#38bdf8',
  red: '#ef4444',
  purple: '#a78bfa',
  grid: '#64748b33',
};
const TICKET_LABELS = { open: 'Open', in_review: 'In review', visit_scheduled: 'Visit scheduled', resolved: 'Resolved', closed: 'Closed' };
const TICKET_COLORS = [CHART.orange, CHART.sky, CHART.purple, CHART.green, '#10b981'];
const compactNumber = (value) => new Intl.NumberFormat('en-PK', { notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);
// Soft highlight behind the hovered bar (the chart library's default is light grey, wrong in the dark theme).
const hoverBand = { fill: '#94a3b8', fillOpacity: 0.12 };
const tooltipStyle = { background: 'var(--color-navy-800)', border: '1px solid var(--color-mist-500)', borderRadius: 12, color: 'var(--color-white)' };

// Shared heading for one analytics card.
function ChartHeading({ title, subtitle }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-xs text-mist-500">{subtitle}</p>
    </div>
  );
}

// Stat tiles, analytics charts, low-stock alert, proof queue and upcoming installations.
export default function AdminDashboard() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData('/admin/dashboard');
  const s = data?.stats;

  return (
    <div className="space-y-8">
      <div>
        <p className="label-caps">Admin dashboard</p>
        <h1 className="mt-2 text-3xl font-semibold">Assalam-o-Alaikum, {user?.name}</h1>
        <p className="mt-2 text-mist-400">Here is what needs attention today.</p>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {s && (
        <>
          {data.lowStock.length > 0 && (
            <section className="card relative overflow-hidden border-solar-500/35 bg-linear-to-br from-solar-500/12 via-navy-800/75 to-navy-950/60 p-0">
              <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-solar-500/10 blur-3xl" />
              <div className="relative flex flex-col gap-4 border-b border-solar-500/15 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-solar-500/15 text-solar-fg ring-1 ring-solar-500/25"><TriangleAlert className="h-5 w-5" /></div>
                  <div>
                    <p className="label-caps text-solar-fg">Inventory attention</p>
                    <h2 className="mt-1 text-xl font-semibold">{data.lowStock.length} item{data.lowStock.length > 1 ? 's are' : ' is'} at or below the alert level</h2>
                    <p className="mt-1 text-sm text-mist-400">Review availability before scheduling another installation.</p>
                  </div>
                </div>
                <Link to="/admin/inventory?low=1" className="btn-solar shrink-0"><Boxes className="h-4 w-4" />Review inventory</Link>
              </div>
              <div className="relative grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
                {data.lowStock.slice(0, 4).map((item) => (
                  <div key={item._id} className="rounded-2xl border border-white/8 bg-navy-950/35 p-4 backdrop-blur-sm">
                    <p className="truncate text-sm font-semibold text-white" title={item.name}>{item.name}</p>
                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div><p className="font-display text-xl font-semibold text-danger-fg">{item.available} <span className="text-sm">{item.unit}</span></p><p className="text-xs text-mist-500">available now</p></div>
                      <span className="rounded-full bg-solar-500/12 px-2.5 py-1 text-xs font-semibold text-solar-fg ring-1 ring-solar-500/25">Alert at {item.lowStockThreshold}</span>
                    </div>
                  </div>
                ))}
                {data.lowStock.length > 4 && <Link to="/admin/inventory?low=1" className="flex min-h-24 items-center justify-center rounded-2xl border border-dashed border-solar-500/30 bg-solar-500/5 p-4 text-center text-sm font-semibold text-solar-fg hover:bg-solar-500/10">+{data.lowStock.length - 4} more low-stock items</Link>}
              </div>
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard icon={ShoppingCart} label="Orders today" value={s.todaysOrders} to="/admin/orders" />
            <StatCard icon={CreditCard} label="Payments to verify" value={s.pendingVerifications} to="/admin/payments" tone={s.pendingVerifications ? 'orange' : 'green'} />
            <StatCard icon={CalendarClock} label="Awaiting scheduling" value={s.awaitingScheduling} to="/admin/scheduling" tone={s.awaitingScheduling ? 'orange' : 'green'} />
            <StatCard icon={CalendarCheck} label="Scheduled installations" value={s.scheduledInstallations} to="/admin/scheduling" tone="sky" />
            <StatCard icon={LifeBuoy} label="Open tickets" value={s.openTickets} to="/admin/tickets" tone={s.openTickets ? 'orange' : 'green'} />
            <StatCard icon={Boxes} label="Low-stock items" value={s.lowStockItems} to="/admin/inventory?low=1" tone={s.lowStockItems ? 'red' : 'green'} />
          </div>

          <section>
            <div className="mb-4">
              <p className="label-caps">Business intelligence</p>
              <h2 className="mt-2 text-2xl font-semibold">Performance overview</h2>
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="card">
                <ChartHeading title="Sales and collections" subtitle="Order value and verified advances for the last six months" />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.analytics.monthlySales} margin={{ left: 4, right: 10, top: 8, bottom: 0 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={compactNumber} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatPKR(value)} />
                      <Legend />
                      <Line type="monotone" dataKey="orderValue" name="Order value" stroke={CHART.green} strokeWidth={3} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="advancesReceived" name="Advance received" stroke={CHART.orange} strokeWidth={3} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card">
                <ChartHeading title="Daily orders" subtitle="New non-cancelled orders during the last 14 days" />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.analytics.dailyOrders} margin={{ left: 0, right: 6, top: 8, bottom: 0 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} interval="equidistantPreserveStart" minTickGap={6} />
                      <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                      <Tooltip cursor={hoverBand} contentStyle={tooltipStyle} />
                      <Bar dataKey="orders" name="Orders" fill={CHART.sky} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card">
                <ChartHeading
                  title="Complaint resolution"
                  subtitle={`${data.analytics.ticketResolution.resolved} resolved · average ${data.analytics.ticketResolution.averageHours || 0} hours`}
                />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.analytics.ticketResolution.statuses} dataKey="count" nameKey="status" innerRadius={55} outerRadius={92} paddingAngle={3}>
                        {data.analytics.ticketResolution.statuses.map((entry, index) => <Cell key={entry.status} fill={TICKET_COLORS[index]} />)}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(value, _name, item) => [value, TICKET_LABELS[item.payload.status]]} />
                      <Legend formatter={(value) => TICKET_LABELS[value] || value} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card">
                <ChartHeading title="Technician workload" subtitle="Scheduled, on-the-way and in-progress jobs" />
                {data.analytics.technicianWorkload.length === 0 ? (
                  <p className="py-24 text-center text-sm text-mist-400">No active technician jobs.</p>
                ) : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.analytics.technicianWorkload} layout="vertical" margin={{ left: 12, right: 12, top: 8, bottom: 0 }}>
                        <CartesianGrid stroke={CHART.grid} horizontal={false} />
                        <XAxis type="number" allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="technician" width={100} tick={{ fill: '#cbd5e1', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <Tooltip cursor={hoverBand} contentStyle={tooltipStyle} />
                        <Legend />
                        <Bar dataKey="installations" name="Installations" stackId="jobs" fill={CHART.green} radius={[0, 0, 0, 0]} />
                        <Bar dataKey="serviceVisits" name="Service visits" stackId="jobs" fill={CHART.orange} radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="card xl:col-span-2">
                <ChartHeading
                  title="Customer satisfaction"
                  subtitle={`${data.analytics.satisfaction.average.toFixed(1)} average from ${data.analytics.satisfaction.total} review${data.analytics.satisfaction.total === 1 ? '' : 's'} · ${data.analytics.satisfaction.sentiment.positive} positive, ${data.analytics.satisfaction.sentiment.neutral} neutral, ${data.analytics.satisfaction.sentiment.negative} negative`}
                />
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.analytics.satisfaction.stars} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="stars" tick={{ fill: '#f59e0b', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} width={28} />
                      <Tooltip cursor={hoverBand} contentStyle={tooltipStyle} />
                      <Bar dataKey="count" name="Reviews" fill={CHART.orange} radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Payment proofs waiting</h2>
                <Link to="/admin/payments" className="sc-tap text-sm font-semibold text-leaf-fg hover:underline">View all</Link>
              </div>
              {data.recentProofs.length === 0 ? (
                <p className="mt-4 text-sm text-mist-400">Nothing to verify right now.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {data.recentProofs.map((o) => (
                    <li key={o._id}>
                      <Link to={`/admin/orders/${o.orderId}`} className="flex items-center justify-between gap-3 py-3 hover:text-white">
                        <span>
                          <span className="font-semibold text-white">{o.orderId}</span>
                          <span className="block text-sm text-mist-400">{o.customer?.name} · {systemName(o)}</span>
                        </span>
                        <span className="text-right text-sm">
                          <span className="font-semibold text-white">{formatPKR(o.paymentReviews?.find((review) => review.status === 'pending')?.amount ?? o.payment?.amount ?? o.advanceAmount)}</span>
                          <span className="block text-xs text-mist-500">{formatDateTime(o.paymentReviews?.find((review) => review.status === 'pending')?.submittedAt ?? o.payment?.submittedAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Upcoming installations</h2>
                <Link to="/admin/scheduling" className="sc-tap shrink-0 text-sm font-semibold text-leaf-fg hover:underline">Scheduling</Link>
              </div>
              {data.upcoming.length === 0 ? (
                <p className="mt-4 text-sm text-mist-400">No installations scheduled yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {data.upcoming.map((a) => (
                    <li key={a._id}>
                      <Link to={`/admin/orders/${a.order?.orderId}`} className="flex items-center justify-between gap-3 py-3">
                        <span>
                          <span className="font-semibold text-white">{formatDateTime(a.scheduledAt)}</span>
                          <span className="block text-sm text-mist-400">{a.order?.orderId} · {a.customer?.name} · {a.order?.address?.area}</span>
                        </span>
                        <span className="flex items-center gap-1 text-sm text-mist-300">
                          {a.technician?.name} <ArrowRight className="h-4 w-4" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
