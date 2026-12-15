// Ticket status timeline (customer and admin ticket pages): the five steps
// Open → In review → Visit scheduled → Resolved → Closed, and the dated history below.
import { Check } from 'lucide-react';
import { TICKET_STEPS, TICKET_STATUS_LABELS, formatDateTime } from '../lib/format.js';

// Step bar plus the list of history entries (newest last).
export default function TicketTimeline({ ticket }) {
  const current = TICKET_STEPS.findIndex((s) => s.key === ticket.status);
  return (
    <div>
      <ol className="sc-ticket-steps grid grid-cols-5 gap-1.5">
        {TICKET_STEPS.map((step, i) => {
          const done = i <= current;
          return (
            <li key={step.key} className="text-center">
              <div className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ring-1 ${done ? 'bg-leaf-500/20 text-leaf-fg ring-leaf-500/50' : 'text-mist-500 ring-white/15'}`}>
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <p className={`mt-1.5 text-[0.7rem] leading-tight ${i === current ? 'font-semibold text-white' : 'text-mist-400'}`}>{step.label}</p>
            </li>
          );
        })}
      </ol>
      <ul className="mt-5 space-y-2.5 border-l border-white/10 pl-4">
        {(ticket.history || []).map((h, i) => (
          <li key={i} className="text-sm">
            <p className="text-mist-100">
              <span className="font-semibold text-white">{TICKET_STATUS_LABELS[h.status] || h.status}</span>
              {h.note ? ` — ${h.note}` : ''}
            </p>
            <p className="text-xs text-mist-500">
              {formatDateTime(h.at)}
              {h.by?.name ? ` · ${h.by.name}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
