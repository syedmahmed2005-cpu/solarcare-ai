// Technician interface availability (/technician/availability): working days, working hours
// and leave days. The scheduling engine uses these when suggesting technicians.
import { useEffect, useState } from 'react';
import { CalendarX, Plus, Save, X } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate, pkDateString, WEEKDAYS } from '../../lib/format.js';
import FormField from '../../components/FormField.jsx';
import { Alert, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

// Loads the technician's availability and saves changes.
export default function TechnicianAvailability() {
  const { data, error, loading, reload } = useApiData('/technician/availability');
  const [form, setForm] = useState(null);
  const [newLeave, setNewLeave] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  // Fill the form once the data arrives.
  useEffect(() => {
    if (!data) return;
    const a = data.availability || {};
    setForm({ workDays: a.workDays || [1, 2, 3, 4, 5, 6], startHour: a.startHour ?? 9, endHour: a.endHour ?? 18, leaveDays: data.leaveDays || [] });
  }, [data]);

  // Turns a working day on or off.
  const toggleDay = (day) =>
    setForm((f) => ({ ...f, workDays: f.workDays.includes(day) ? f.workDays.filter((d) => d !== day) : [...f.workDays, day].sort() }));

  // Adds the chosen date to the leave days.
  function addLeave() {
    if (!newLeave) return;
    setForm((f) => ({ ...f, leaveDays: [...new Set([...f.leaveDays, newLeave])].sort() }));
    setNewLeave('');
    setErrors((e) => ({ ...e, leaveDays: undefined }));
  }

  // Saves everything.
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    setErrors({});
    try {
      await api('/technician/availability', {
        method: 'PUT',
        body: { workDays: form.workDays, startHour: Number(form.startHour), endHour: Number(form.endHour), leaveDays: form.leaveDays },
      });
      setMessage({ type: 'success', text: 'Availability saved. New jobs will be scheduled around it.' });
      reload();
    } catch (err) {
      setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k.replace(/^leaveDays\.\d+$/, 'leaveDays'), v])));
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader label="Availability" title="Your working days and leave" subtitle="The admin's scheduling suggestions use these. Jobs already booked are not moved." />
      {loading && !form && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {form && (
        <form onSubmit={save} className="card max-w-3xl space-y-6" noValidate>
          {message && <Alert type={message.type}>{message.text}</Alert>}

          <div>
            <span className="field-label">Working days</span>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d, i) => (
                <label key={d} className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ring-1 transition ${form.workDays.includes(i) ? 'bg-solar-500/15 text-solar-fg ring-solar-500/50' : 'text-mist-400 ring-white/10'}`}>
                  <input type="checkbox" className="sr-only" checked={form.workDays.includes(i)} onChange={() => toggleDay(i)} />
                  {d}
                </label>
              ))}
            </div>
            {errors.workDays && <p className="mt-1.5 text-xs text-danger-fg">{errors.workDays}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Start hour (0–23)" name="startHour" type="number" min="5" max="20" value={form.startHour} onChange={(e) => setForm({ ...form, startHour: e.target.value })} error={errors.startHour} />
            <FormField label="End hour (0–23)" name="endHour" type="number" min="8" max="23" value={form.endHour} onChange={(e) => setForm({ ...form, endHour: e.target.value })} error={errors.endHour} hint="At least 6 hours after the start." />
          </div>

          <div>
            <span className="field-label">Leave days</span>
            {form.leaveDays.length ? (
              <ul className="mb-3 flex flex-wrap gap-2">
                {form.leaveDays.map((d) => (
                  <li key={d} className="inline-flex items-center gap-1.5 rounded-lg bg-solar-500/10 px-3 py-1.5 text-sm text-solar-fg ring-1 ring-solar-500/30">
                    <CalendarX className="h-4 w-4" /> {formatDate(`${d}T12:00:00+05:00`)}
                    <button type="button" onClick={() => setForm({ ...form, leaveDays: form.leaveDays.filter((x) => x !== d) })} aria-label={`Remove leave on ${d}`} className="ml-1 hover:text-white">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-mist-400">No leave days planned.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" className="input w-48" min={pkDateString(0)} max={pkDateString(365)} value={newLeave} onChange={(e) => setNewLeave(e.target.value)} aria-label="Leave date" />
              <button type="button" className="btn-ghost" onClick={addLeave} disabled={!newLeave}><Plus className="h-4 w-4" /> Add leave day</button>
            </div>
            {errors.leaveDays && <p className="mt-1.5 text-xs text-danger-fg">{errors.leaveDays}</p>}
          </div>

          <button className="btn-primary" disabled={busy}><Save className="h-4 w-4" /> {busy ? 'Saving…' : 'Save availability'}</button>
        </form>
      )}
    </div>
  );
}
