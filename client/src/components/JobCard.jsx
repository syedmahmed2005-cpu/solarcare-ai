// One job in the technician interface lists (dashboard, schedule, my jobs): time, type,
// customer, address, system (or the complaint for a service visit) and status.
import { Link } from 'react-router';
import { Clock, MapPin, User, Wrench, Zap } from 'lucide-react';
import { Badge, JobStatusBadge } from './ui.jsx';
import { formatDateTime, systemName, TICKET_CATEGORY_LABELS } from '../lib/format.js';

// Compact job row: when, where, who and what, with the status badge.
export default function JobCard({ job }) {
  const order = job.order;
  return (
    <Link
      to={`/technician/jobs/${job._id}`}
      className="card flex flex-col gap-3 p-5 transition hover:ring-1 hover:ring-solar-500/40 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-display font-semibold text-white">
            <Clock className="h-4 w-4 text-solar-fg" /> {formatDateTime(job.scheduledAt)}
          </span>
          <span className="label-caps text-[0.65rem]">{job.type === 'installation' ? 'Installation' : 'Service visit'}</span>
          <span className="text-sm text-mist-400">{job.ticket?.ticketId || order?.orderId}</span>
          {job.ticket?.safetyRelated && <Badge tone="red">Safety</Badge>}
        </div>
        <p className="flex items-center gap-1.5 text-sm text-mist-300">
          <User className="h-4 w-4 shrink-0 text-mist-500" /> {job.customer?.name || 'Customer'}
        </p>
        <p className="flex items-start gap-1.5 text-sm text-mist-300">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-mist-500" /> {job.location?.address || 'Address not set'}
        </p>
        {job.type === 'service' && job.ticket ? (
          <p className="flex items-start gap-1.5 text-sm text-mist-300">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-mist-500" />
            <span>
              <span className="font-medium text-white">{TICKET_CATEGORY_LABELS[job.ticket.category]}</span> — {job.ticket.aiSummary || job.ticket.description}
            </span>
          </p>
        ) : (
          order && (
            <p className="flex items-center gap-1.5 text-sm text-mist-300">
              <Zap className="h-4 w-4 shrink-0 text-mist-500" /> {systemName(order)}
            </p>
          )
        )}
      </div>
      <JobStatusBadge status={job.status} />
    </Link>
  );
}
