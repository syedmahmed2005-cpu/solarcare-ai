// Technician interface "My Ratings" (/technician/ratings): average rating, star distribution and
// each customer review with its themes.
import { Star } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import StarRating from '../../components/StarRating.jsx';

const SENTIMENT_TONE = { positive: 'green', neutral: 'gray', negative: 'red' };

// Average, distribution and review list.
export default function TechnicianRatings() {
  const { data, error, loading, reload } = useApiData('/technician/reviews');

  return (
    <div>
      <PageHeader label="My ratings" title="What customers say" subtitle="Ratings from installations and service visits you completed." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.count === 0 && <EmptyState icon={Star} title="No reviews yet" text="Customers can rate each job after you complete it." />}
      {data && data.count > 0 && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_2fr]">
          <section className="card text-center">
            <p className="font-display text-5xl font-bold text-white">{data.average.toFixed(1)}</p>
            <div className="mt-2 flex justify-center"><StarRating value={data.average} /></div>
            <p className="mt-1 text-sm text-mist-400">{data.count} review{data.count > 1 ? 's' : ''}</p>
            <ul className="mt-5 space-y-1.5 text-left text-sm">
              {[5, 4, 3, 2, 1].map((n) => (
                <li key={n} className="flex items-center gap-2">
                  <span className="w-8 text-mist-400">{n} ★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-linear-to-r from-solar-400 to-solar-500" style={{ width: `${(data.distribution[n] / data.count) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right text-mist-400">{data.distribution[n]}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-3">
            {data.reviews.map((r) => (
              <div key={r._id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StarRating value={r.stars} />
                  <span className="text-xs text-mist-500">
                    {r.customer} · {r.jobType === 'service' ? 'Service visit' : 'Installation'} {r.reference} · {formatDate(r.createdAt)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-mist-100">{r.text}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.sentiment && <Badge tone={SENTIMENT_TONE[r.sentiment]}>{r.sentiment}</Badge>}
                  {(r.themes || []).map((t) => <Badge key={t}>{t}</Badge>)}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
