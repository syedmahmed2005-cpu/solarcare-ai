// Admin interface scheduling panel (inside the order detail page): stock check, technicians
// ranked by the scheduling engine with their earliest slot, and the confirm form.
import { useState } from 'react';
import { CalendarCheck, MapPin, Star, Wrench } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDateTime, toPkInputValue, fromPkInputValue } from '../../lib/format.js';
import { Alert, LoadingState, ErrorState, Badge } from '../../components/ui.jsx';

// Green/orange message about stock plus the full parts list.
function StockCheck({ stock }) {
  const short = stock.lines.filter((l) => l.short > 0);
  return (
    <div>
      {stock.ok ? (
        <Alert type="success">All parts for this package are in stock.</Alert>
      ) : (
        <Alert type="warning">
          Stock is short for {short.length} item{short.length > 1 ? 's' : ''}: {short.map((l) => `${l.name} (need ${l.needed}, ${l.available} available)`).join('; ')}.
        </Alert>
      )}
      <details className="mt-3 rounded-xl border border-white/8 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-white">Parts list ({stock.lines.length} items)</summary>
        <table className="mt-3 w-full text-sm">
          <thead className="text-xs uppercase tracking-wider text-mist-500">
            <tr>
              <th className="py-1.5 text-left font-semibold">Item</th>
              <th className="py-1.5 text-right font-semibold">Needed</th>
              <th className="py-1.5 text-right font-semibold">Available</th>
            </tr>
          </thead>
          <tbody>
            {stock.lines.map((l) => (
              <tr key={l.sku} className="border-t border-white/8">
                <td className="py-1.5 text-mist-300">{l.name}</td>
                <td className="py-1.5 text-right text-white">{l.needed} {l.unit}</td>
                <td className={`py-1.5 text-right font-semibold ${l.short ? 'text-danger-fg' : 'text-leaf-fg'}`}>{l.available}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// Thin bar showing a technician's score out of 100.
function ScoreBar({ value }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full bg-linear-to-r from-leaf-500 to-leaf-600" style={{ width: `${value}%` }} />
    </div>
  );
}

// Scheduling engine UI: stock check first, then ranked technicians, then confirm.
export default function SchedulePanel({ order, onScheduled }) {
  const { data, error, loading, reload } = useApiData(`/admin/orders/${order.orderId}/schedule-suggestions`);
  const [techId, setTechId] = useState('');
  const [when, setWhen] = useState('');
  const [allowShortage, setAllowShortage] = useState(false);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const pick = (s) => {
    setTechId(s.technician._id);
    setWhen(toPkInputValue(s.earliestSlot));
    setFieldErrors({});
    setMessage('');
  };

  async function confirm() {
    setMessage('');
    if (!techId) return setFieldErrors({ technicianId: 'Choose a technician' });
    if (!when) return setFieldErrors({ scheduledAt: 'Choose the installation date and time' });
    setSaving(true);
    try {
      await api(`/admin/orders/${order.orderId}/schedule`, {
        method: 'POST',
        body: { technicianId: techId, scheduledAt: fromPkInputValue(when), allowShortage, ...(notes.trim() ? { notes } : {}) },
      });
      onScheduled();
    } catch (err) {
      setFieldErrors(err.fieldErrors);
      setMessage(err.message);
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label="Checking stock and technicians…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { stock, suggestions } = data;
  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-mist-400">1. Inventory check</h3>
        <StockCheck stock={stock} />
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-mist-400">2. Suggested technicians</h3>
        <div className="space-y-3" role="radiogroup" aria-label="Technician">
          {suggestions.map((s, i) => {
            const selected = techId === s.technician._id;
            return (
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                key={s.technician._id}
                onClick={() => pick(s)}
                disabled={!s.eligible}
                className={`w-full rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-55 ${
                  selected ? 'border-leaf-500/60 bg-leaf-500/10' : 'border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 font-semibold text-white">
                      {i === 0 && s.eligible && <Star className="h-4 w-4 fill-current text-solar-fg" aria-label="Best match" />}
                      {s.technician.name}
                      {!s.eligible && <Badge tone="red">Not available</Badge>}
                      {s.eligible && !s.areaMatch && <Badge tone="orange">Outside area</Badge>}
                    </p>
                    <p className="mt-0.5 text-sm text-mist-400">
                      Earliest: <span className="font-semibold text-white">{s.earliestSlot ? formatDateTime(s.earliestSlot) : '—'}</span>
                    </p>
                  </div>
                  <div className="w-28 text-right">
                    <p className="font-display text-lg font-bold text-white">{s.score}<span className="text-xs text-mist-500">/100</span></p>
                    <ScoreBar value={s.score} />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <Badge tone={s.breakdown.area ? 'green' : 'gray'}><MapPin className="mr-1 h-3 w-3" />Area {s.breakdown.area}</Badge>
                  <Badge tone={s.breakdown.skills ? 'green' : 'gray'}><Wrench className="mr-1 h-3 w-3" />Skills {s.breakdown.skills}</Badge>
                  <Badge tone={s.breakdown.availability ? 'green' : 'gray'}>Availability {s.breakdown.availability}</Badge>
                  <Badge tone={s.breakdown.workload ? 'green' : 'gray'}>Workload {s.breakdown.workload}</Badge>
                </div>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-mist-400">
                  {s.reasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              </button>
            );
          })}
          {suggestions.length === 0 && <Alert type="warning">There are no active technicians. Add one under Technicians first.</Alert>}
        </div>
        {fieldErrors.technicianId && <p className="mt-1.5 text-xs text-danger-fg">{fieldErrors.technicianId}</p>}
      </div>

      <div className="space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-mist-400">3. Confirm</h3>
        <div>
          <label htmlFor="field-scheduledAt" className="field-label">Installation date & time (Pakistan time)</label>
          <input
            id="field-scheduledAt"
            type="datetime-local"
            className={`input ${fieldErrors.scheduledAt ? 'input-error' : ''}`}
            value={when}
            step={1800}
            onChange={(e) => {
              setWhen(e.target.value);
              setFieldErrors({});
            }}
          />
          {fieldErrors.scheduledAt ? (
            <p className="mt-1.5 text-xs text-danger-fg">{fieldErrors.scheduledAt}</p>
          ) : (
            <p className="mt-1.5 text-xs text-mist-500">Filled with the technician&apos;s earliest slot. Installations take about {data.durationHours} hours.</p>
          )}
        </div>
        <div>
          <label htmlFor="field-notes" className="field-label">Notes for the technician (optional)</label>
          <textarea id="field-notes" rows={2} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </div>
        {!stock.ok && (
          <label className="flex items-start gap-3 text-sm text-mist-300">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#F59E0B]" checked={allowShortage} onChange={(e) => setAllowShortage(e.target.checked)} />
            Schedule anyway — I will restock the short items before the installation date.
          </label>
        )}
        {message && <Alert type="error">{message}</Alert>}
        <button className="btn-primary w-full py-3" onClick={confirm} disabled={saving || (!stock.ok && !allowShortage)}>
          <CalendarCheck className="h-4 w-4" /> {saving ? 'Scheduling…' : 'Confirm schedule & reserve stock'}
        </button>
      </div>
    </div>
  );
}
