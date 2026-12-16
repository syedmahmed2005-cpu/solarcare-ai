// Small shared UI pieces used by every interface (both themes): spinner, alert box,
// theme toggle, page header, loading/error/empty states, badges, stat tiles and detail rows.
import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, Info, LoaderCircle, Moon, Sun, TriangleAlert } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import { JOB_STATUS_LABELS, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, TICKET_STATUS_LABELS } from '../lib/format.js';

// Spinning loader with a label; fullScreen centres it on the page.
export function Spinner({ label = 'Loading…', fullScreen = false }) {
  const content = (
    <div className="flex items-center gap-3 text-mist-300" role="status">
      <LoaderCircle className="h-5 w-5 animate-spin text-leaf-fg" />
      <span className="text-sm">{label}</span>
    </div>
  );
  if (!fullScreen) return content;
  return <div className="flex min-h-screen items-center justify-center">{content}</div>;
}

const ALERT_STYLES = {
  error: { box: 'border-red-400/30 bg-red-500/10 text-danger-fg-strong', Icon: AlertCircle },
  success: { box: 'border-leaf-500/30 bg-leaf-500/10 text-leaf-fg', Icon: CheckCircle2 },
  warning: { box: 'border-solar-500/30 bg-solar-500/10 text-solar-fg-soft', Icon: TriangleAlert },
  info: { box: 'border-sky-400/30 bg-sky-500/10 text-sky-fg', Icon: Info },
};

// Coloured message box (error, success, warning or info).
export function Alert({ type = 'info', children, className = '' }) {
  const { box, Icon } = ALERT_STYLES[type];
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${box} ${className}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

// Sun/moon button that switches between the light and dark theme.
export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const label = isLight ? 'Switch to dark theme' : 'Switch to light theme';
  return (
    <button type="button" onClick={toggleTheme} className={`btn-ghost px-3 ${className}`} aria-label={label} title={label}>
      {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-solar-fg" />}
    </button>
  );
}

// Page title block with the small uppercase label and optional action buttons.
export function PageHeader({ label, title, subtitle, actions }) {
  return (
    <div className="sc-page-header mb-6 flex flex-col gap-4 border-b border-white/7 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {label && <p className="label-caps inline-flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-solar-400" aria-hidden="true" />{label}</p>}
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-6 text-mist-400">{subtitle}</p>}
      </div>
      {actions && <div className="sc-page-actions flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

// Card with a spinner while a page loads.
export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="card flex justify-center py-12">
      <Spinner label={label} />
    </div>
  );
}

// Error message with an optional "Try again" button.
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

// Friendly message when a list is empty.
export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="card flex flex-col items-center border-dashed py-10 text-center">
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

// Small coloured pill (green, orange, sky, red or gray).
export function Badge({ tone = 'gray', children }) {
  return <span className={`inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-[0.7rem] font-semibold ring-1 ${TONES[tone]}`}>{children}</span>;
}

const ORDER_TONE = { pending: 'orange', payment_verified: 'sky', scheduled: 'sky', in_progress: 'sky', completed: 'green', cancelled: 'red' };
const PAYMENT_TONE = { not_submitted: 'orange', submitted: 'sky', partially_paid: 'orange', verified: 'green', fully_paid: 'green', rejected: 'red' };

// Badge for an order status (Pending, Scheduled, …).
export const OrderStatusBadge = ({ status }) => <Badge tone={ORDER_TONE[status]}>{ORDER_STATUS_LABELS[status] || status}</Badge>;
const JOB_TONE = { scheduled: 'sky', en_route: 'orange', in_progress: 'orange', completed: 'green', cancelled: 'red', missed: 'red' };
// Badge for a technician job status (Scheduled, On the way, …).
export const JobStatusBadge = ({ status }) => <Badge tone={JOB_TONE[status]}>{JOB_STATUS_LABELS[status] || status}</Badge>;
const TICKET_TONE = { open: 'orange', in_review: 'sky', visit_scheduled: 'sky', resolved: 'green', closed: 'gray' };
// Badge for a ticket status (Open, In review, …).
export const TicketStatusBadge = ({ status }) => <Badge tone={TICKET_TONE[status]}>{TICKET_STATUS_LABELS[status] || status}</Badge>;
// Badge for a payment status (Advance due, Verified, …).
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
  const cls = 'card flex items-center gap-3 p-4';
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

// "← Back" link shown above detail pages.
export function BackLink({ to, children }) {
  return (
    <Link to={to} className="sc-tap mb-4 inline-flex text-sm font-medium text-mist-400 hover:text-white">
      ← {children}
    </Link>
  );
}

// The "Preliminary — subject to site inspection" label.
export function PreliminaryLabel({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-solar-500/40 bg-solar-500/10 px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.15em] text-solar-fg ${className}`}>
      Preliminary — subject to site inspection
    </span>
  );
}
