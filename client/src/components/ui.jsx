// Small shared UI pieces used across pages (both themes).
import { Link } from 'react-router';
import Spinner from './Spinner.jsx';
import Alert from './Alert.jsx';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../lib/format.js';

export function PageHeader({ label, title, subtitle, actions }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {label && <p className="label-caps">{label}</p>}
        <h1 className="accent-underline mt-2 text-3xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-4 max-w-2xl text-mist-300">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="card flex justify-center py-12">
      <Spinner label={label} />
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <Alert type="error">
      {error?.message || 'Something went wrong.'}{' '}
      {onRetry && (
        <button onClick={onRetry} className="font-semibold underline underline-offset-2">
          Try again
        </button>
      )}
    </Alert>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="card flex flex-col items-center py-12 text-center">
      {Icon && (
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-leaf-500/10 text-leaf-fg">
          <Icon className="h-7 w-7" />
        </div>
      )}
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      {text && <p className="mt-2 max-w-md text-sm text-mist-400">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

const TONES = {
  green: 'bg-leaf-500/12 text-leaf-fg ring-leaf-500/25',
  orange: 'bg-solar-500/12 text-solar-fg ring-solar-500/25',
  sky: 'bg-sky-500/12 text-sky-fg ring-sky-500/25',
  red: 'bg-red-500/12 text-danger-fg ring-red-500/25',
  gray: 'bg-white/5 text-mist-300 ring-white/10',
};

export function Badge({ tone = 'gray', children }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${TONES[tone]}`}>{children}</span>;
}

const ORDER_TONE = { pending: 'orange', payment_verified: 'sky', scheduled: 'sky', in_progress: 'sky', completed: 'green', cancelled: 'red' };
const PAYMENT_TONE = { not_submitted: 'orange', submitted: 'sky', verified: 'green', rejected: 'red' };

export const OrderStatusBadge = ({ status }) => <Badge tone={ORDER_TONE[status]}>{ORDER_STATUS_LABELS[status] || status}</Badge>;
export const PaymentStatusBadge = ({ status = 'not_submitted' }) => (
  <Badge tone={PAYMENT_TONE[status]}>{PAYMENT_STATUS_LABELS[status] || status}</Badge>
);

// Number tile for dashboards. `tone` highlights tiles that need attention.
export function StatCard({ icon: Icon, label, value, to, tone = 'green', hint }) {
  const toneClass = {
    green: 'bg-leaf-500/10 text-leaf-fg',
    orange: 'bg-solar-500/10 text-solar-fg',
    red: 'bg-red-500/10 text-danger-fg',
    sky: 'bg-sky-500/10 text-sky-fg',
  }[tone];
  const body = (
    <>
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${toneClass}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="font-display text-2xl font-bold text-white">{value}</p>
        <p className="text-sm text-mist-400">{label}</p>
        {hint && <p className="text-xs text-mist-500">{hint}</p>}
      </div>
    </>
  );
  const cls = 'card flex items-center gap-4 p-5';
  return to ? (
    <Link to={to} className={`${cls} transition hover:ring-1 hover:ring-leaf-500/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// Label / value pair for detail cards.
export function InfoRow({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-sm text-mist-400">{label}</dt>
      <dd className="text-sm font-medium text-white sm:text-right">{children}</dd>
    </div>
  );
}

export function BackLink({ to, children }) {
  return (
    <Link to={to} className="mb-4 inline-flex text-sm font-medium text-mist-400 hover:text-white">
      ← {children}
    </Link>
  );
}

export function PreliminaryLabel({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-solar-500/40 bg-solar-500/10 px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.15em] text-solar-fg ${className}`}>
      Preliminary — subject to site inspection
    </span>
  );
}
