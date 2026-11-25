// Star rating (reviews in the customer, technician and admin interfaces). Read-only when no
// `onChange` is given; otherwise five buttons to choose 1-5 stars.
import { Star } from 'lucide-react';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Shows `value` stars, or lets the user pick a value.
export default function StarRating({ value = 0, onChange, size = 'h-5 w-5' }) {
  const stars = [1, 2, 3, 4, 5];
  if (!onChange) {
    return (
      <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
        {stars.map((n) => (
          <Star key={n} className={`${size} ${n <= Math.round(value) ? 'fill-current text-solar-fg' : 'text-mist-500'}`} />
        ))}
      </span>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {stars.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => onChange(n)}
            className="rounded-md p-0.5 transition hover:scale-110"
          >
            <Star className={`h-8 w-8 ${n <= value ? 'fill-current text-solar-fg' : 'text-mist-500'}`} />
          </button>
        ))}
      </div>
      {value > 0 && <span className="text-sm font-semibold text-white">{LABELS[value]}</span>}
    </div>
  );
}
