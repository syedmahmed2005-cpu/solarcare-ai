// Customer interface reviews (/customer/reviews?job=<appointment id>): rate each completed
// installation or service visit (1-5 stars + a short review) and see your earlier reviews.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Send, Star } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { Alert, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';
import StarRating from '../../components/StarRating.jsx';

// Star picker and text box for one completed job.
function ReviewForm({ job, highlight, onSaved }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // Sends the review.
  async function submit(e) {
    e.preventDefault();
    const clientErrors = {};
    if (!stars) clientErrors.stars = 'Choose 1 to 5 stars';
    if (text.trim().length < 5) clientErrors.text = 'Write a few words about the service';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);
    setBusy(true);
    try {
      await api('/customer/reviews', { method: 'POST', body: { appointmentId: job._id, stars, text: text.trim() } });
      onSaved();
    } catch (err) {
      setErrors({ form: err.message, ...(err.fieldErrors || {}) });
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`card space-y-4 ${highlight ? 'ring-1 ring-leaf-500/50' : ''}`} noValidate>
      <div>
        <h2 className="font-semibold text-white">{job.label}</h2>
        <p className="text-sm text-mist-400">
          {job.technician?.name || 'Technician'} · completed {formatDate(job.completedAt)}
        </p>
      </div>
      {errors.form && <Alert type="error">{errors.form}</Alert>}
      <div>
        <StarRating value={stars} onChange={(n) => { setStars(n); setErrors((er) => ({ ...er, stars: undefined })); }} />
        {errors.stars && <p className="mt-1.5 text-xs text-danger-fg">{errors.stars}</p>}
      </div>
      <div>
        <textarea
          className={`input ${errors.text ? 'input-error' : ''}`}
          rows={3}
          placeholder="How was the work, the timing and the technician?"
          value={text}
          onChange={(e) => { setText(e.target.value); setErrors((er) => ({ ...er, text: undefined })); }}
          aria-label="Your review"
        />
        {errors.text && <p className="mt-1.5 text-xs text-danger-fg">{errors.text}</p>}
      </div>
      <button className="btn-primary" disabled={busy}><Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Submit review'}</button>
    </form>
  );
}

// Jobs waiting for a review, and the customer's reviews.
export default function CustomerReviews() {
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useApiData('/customer/reviews');
  const [thanks, setThanks] = useState(false);
  const focusJob = params.get('job');

  const saved = () => {
    setThanks(true);
    reload();
  };

  return (
    <div>
      <PageHeader label="Reviews" title="Rate our service" subtitle="Your stars are published exactly as you give them and help our technicians improve." />
      {thanks && <Alert type="success" className="mb-5">Thank you for your review!</Alert>}
      {loading && !data && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold">Waiting for your review</h2>
            {data.toReview.length === 0 ? (
              <p className="text-sm text-mist-400">Nothing to review right now. You can rate each installation and service visit once it is completed.</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {[...data.toReview]
                  .sort((a, b) => (b._id === focusJob) - (a._id === focusJob))
                  .map((job) => (
                    <ReviewForm key={job._id} job={job} highlight={job._id === focusJob} onSaved={saved} />
                  ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Your reviews</h2>
            {data.reviews.length === 0 ? (
              <EmptyState icon={Star} title="No reviews yet" text="Your reviews will appear here." />
            ) : (
              <div className="space-y-3">
                {data.reviews.map((r) => (
                  <div key={r._id} className="card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StarRating value={r.stars} />
                      <span className="text-xs text-mist-500">{formatDate(r.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm text-mist-100">{r.text}</p>
                    <p className="mt-1 text-xs text-mist-500">{r.label} · {r.technician?.name}</p>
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
