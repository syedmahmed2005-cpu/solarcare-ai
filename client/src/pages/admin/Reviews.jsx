// Admin interface reviews (/admin/reviews): per-technician cards (average, sentiment counts and
// a Gemini summary of recurring issues and strengths) and all reviews with filters for
// technician, sentiment, stars and job type.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Sparkles, Star } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate, formatDateTime } from '../../lib/format.js';
import { Alert, Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import StarRating from '../../components/StarRating.jsx';

const SENTIMENT_TONE = { positive: 'green', neutral: 'gray', negative: 'red' };

// One technician: numbers and the summary (generated on request).
function TechnicianCard({ tech, onGenerated, onView }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const s = tech.summary;

  // Asks the server to (re)generate the Gemini summary.
  async function generate() {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/reviews/summary/${tech._id}`, { method: 'POST' });
      onGenerated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white">{tech.name}</h3>
          <div className="mt-1 flex items-center gap-2 text-sm text-mist-400">
            <StarRating value={tech.average} size="h-4 w-4" /> {tech.average.toFixed(1)} · {tech.count} review{tech.count === 1 ? '' : 's'}
          </div>
        </div>
        <div className="flex gap-1">
          <Badge tone="green">{tech.sentiment.positive}</Badge>
          <Badge tone="gray">{tech.sentiment.neutral}</Badge>
          <Badge tone="red">{tech.sentiment.negative}</Badge>
        </div>
      </div>
      {error && <Alert type="error" className="mt-3">{error}</Alert>}
      {s ? (
        <div className="mt-4 space-y-2 text-sm">
          <p className="text-mist-200">{s.summary}</p>
          {s.issues?.length > 0 && <p><span className="font-semibold text-danger-fg">Recurring issues:</span> <span className="text-mist-300">{s.issues.join('; ')}</span></p>}
          {s.strengths?.length > 0 && <p><span className="font-semibold text-leaf-fg">Strengths:</span> <span className="text-mist-300">{s.strengths.join('; ')}</span></p>}
          <p className="text-xs text-mist-500">
            {s.generatedBy === 'gemini' ? 'Gemini' : 'Review themes (Gemini unavailable)'} · {s.reviewCount} reviews · {formatDateTime(s.generatedAt)}
          </p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-mist-400">{tech.count ? 'No summary yet.' : 'No reviews yet.'}</p>
      )}
      {tech.count > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => onView('')}><Star className="h-4 w-4" /> All {tech.count}</button>
          <button className="btn-ghost" onClick={() => onView('1')}><Star className="h-4 w-4" /> 1-star complaints {tech.oneStar || 0}</button>
          <button className="btn-ghost" onClick={() => onView('5')}><Star className="h-4 w-4" /> 5-star praise {tech.fiveStar || 0}</button>
          <button className="btn-ghost" onClick={generate} disabled={busy}>
            <Sparkles className="h-4 w-4" /> {busy ? 'Summarising…' : s ? 'Refresh summary' : 'Summarise with Gemini'}
          </button>
        </div>
      )}
    </div>
  );
}

// Technician summaries and the filtered review list.
export default function AdminReviews() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const { data, error, loading, reload } = useApiData(`/admin/reviews${query ? `?${query}` : ''}`);

  // Sets or clears one filter in the URL.
  const setFilter = (name, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  };

  const openTechnicianReviews = (technician, stars = '') => {
    const next = new URLSearchParams(params);
    next.set('technician', technician);
    if (stars) next.set('stars', stars);
    else next.delete('stars');
    next.delete('sentiment');
    setParams(next);
  };

  const ratingTab = params.get('stars') === '1' ? 'complaints' : params.get('stars') === '5' ? 'praise' : params.has('stars') ? 'custom' : 'all';
  const setRatingTab = (tab) => {
    const next = new URLSearchParams(params);
    if (tab === 'complaints') next.set('stars', '1');
    else if (tab === 'praise') next.set('stars', '5');
    else next.delete('stars');
    setParams(next);
  };

  return (
    <div>
      <PageHeader label="Technician performance" title="Ratings & complaints" subtitle="Read every customer review, isolate one-star complaints and five-star praise, and inspect performance technician by technician." />
      {loading && !data && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold">By technician</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {data.technicians.filter((t) => t.isActive || t.count).map((t) => (
                <TechnicianCard key={t._id} tech={t} onGenerated={reload} onView={(stars) => openTechnicianReviews(t._id, stars)} />
              ))}
            </div>
          </section>

          <section>
            <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Rating category">
              {[
                ['all', 'All feedback'],
                ['complaints', '1-star complaints'],
                ['praise', '5-star praise'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={ratingTab === key}
                  className={ratingTab === key ? 'btn-primary' : 'btn-ghost'}
                  onClick={() => setRatingTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
              <select className="input w-48" value={params.get('technician') || ''} onChange={(e) => setFilter('technician', e.target.value)} aria-label="Technician">
                <option value="">All technicians</option>
                {data.technicians.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
              </select>
              <select className="input w-40" value={params.get('sentiment') || ''} onChange={(e) => setFilter('sentiment', e.target.value)} aria-label="Sentiment">
                <option value="">Any sentiment</option>
                <option value="positive">Positive</option>
                <option value="neutral">Neutral</option>
                <option value="negative">Negative</option>
              </select>
              <select className="input w-32" value={params.get('stars') || ''} onChange={(e) => setFilter('stars', e.target.value)} aria-label="Stars">
                <option value="">Any stars</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
              </select>
              <select className="input w-40" value={params.get('jobType') || ''} onChange={(e) => setFilter('jobType', e.target.value)} aria-label="Job type">
                <option value="">All jobs</option>
                <option value="installation">Installations</option>
                <option value="service">Service visits</option>
              </select>
            </div>
            {data.reviews.length === 0 ? (
              <EmptyState icon={Star} title="No reviews match" text="Change the filters to see more." />
            ) : (
              <div className="space-y-3">
                {data.reviews.map((r) => (
                  <div key={r._id} className="card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <StarRating value={r.stars} />
                        <span className="text-sm font-semibold text-white">{r.technician?.name}</span>
                      </div>
                      <span className="text-xs text-mist-500">
                        {r.customer?.name} · {r.jobType === 'service' ? `Service ${r.ticket?.ticketId || ''}` : `Installation ${r.order?.orderId || ''}`} · {formatDate(r.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-mist-100">{r.text}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.sentiment && <Badge tone={SENTIMENT_TONE[r.sentiment]}>{r.sentiment}</Badge>}
                      {r.stars === 1 && <Badge tone="red">Complaint</Badge>}
                      {r.stars === 5 && <Badge tone="green">Excellent feedback</Badge>}
                      {(r.themes || []).map((t) => <Badge key={t}>{t}</Badge>)}
                      {r.analyzedBy === 'keywords' && <Badge tone="orange">keyword fallback</Badge>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
