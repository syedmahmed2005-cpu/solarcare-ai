// Order progress timeline (customer and admin interfaces):
// Pending → Payment Verified → Scheduled → In Progress → Completed, with dates.
import { Check } from 'lucide-react';
import { ORDER_STEPS, formatDate } from '../lib/format.js';

// Shows the five order steps with the date each one was reached.
export default function OrderTimeline({ order }) {
  const currentIndex = ORDER_STEPS.findIndex((s) => s.status === order.status);
  const reachedAt = (status) => order.statusHistory?.find((h) => h.status === status)?.at;

  // Extra line under "Order placed" while the order waits for payment.
  const paymentHint = {
    not_submitted: 'Waiting for your advance payment',
    submitted: 'Payment proof received — awaiting verification',
    rejected: 'Payment proof rejected — please resubmit',
    verified: 'Advance payment confirmed',
  }[order.payment?.status || 'not_submitted'];

  if (order.status === 'cancelled') {
    return <p className="text-sm text-danger-fg">This order was cancelled.</p>;
  }

  return (
    <ol className="sc-order-timeline relative">
      {ORDER_STEPS.map((step, i) => {
        const done = i < currentIndex || order.status === 'completed';
        const current = i === currentIndex && order.status !== 'completed';
        const date = reachedAt(step.status);
        const isLast = i === ORDER_STEPS.length - 1;
        return (
          <li key={step.status} className="relative flex gap-4 pb-7 last:pb-0">
            {!isLast && (
              <span
                className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${done ? 'bg-linear-to-b from-leaf-500 to-leaf-600' : 'bg-white/10'}`}
                aria-hidden="true"
              />
            )}
            <span
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                done
                  ? 'bg-linear-to-br from-leaf-500 to-leaf-600 text-ink'
                  : current
                    ? 'bg-linear-to-br from-solar-400 to-solar-500 text-ink ring-4 ring-solar-500/20'
                    : 'border border-white/15 bg-navy-950/60 text-mist-500'
              }`}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <div className="pt-1">
              <p className={`font-semibold ${done || current ? 'text-white' : 'text-mist-500'}`}>{step.label}</p>
              <p className="text-sm text-mist-400">
                {date ? formatDate(date, true) : current ? 'Current step' : 'Upcoming'}
                {current && step.status === 'pending' ? ` · ${paymentHint}` : ''}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
