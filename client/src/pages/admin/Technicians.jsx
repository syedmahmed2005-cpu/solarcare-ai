// Admin interface technicians (/admin/technicians): create technician accounts with skills,
// service areas and working hours, edit them, reset their password, and deactivate/activate.
import { useState } from 'react';
import { Link } from 'react-router';
import { Plus, Pencil, Power, UserCog, Mail, Phone, MapPin, Clock, KeyRound, Star } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatPhone, WEEKDAYS } from '../../lib/format.js';
import Modal from '../../components/Modal.jsx';
import FormField from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';

const SKILLS = ['installation', 'inverter', 'battery', 'wiring', 'maintenance', 'net-metering'];

// Dialog to create a technician account or edit one.
function TechnicianForm({ tech, onSaved, onClose }) {
  const editing = Boolean(tech);
  const a = tech?.profile?.availability || {};
  const [form, setForm] = useState({
    name: tech?.name || '',
    email: tech?.email || '',
    phone: tech?.phone ? `0${tech.phone.slice(2)}` : '',
    password: '',
    skills: tech?.profile?.skills || ['installation'],
    serviceAreas: (tech?.profile?.serviceAreas || []).join(', '),
    workDays: a.workDays || [1, 2, 3, 4, 5, 6],
    startHour: a.startHour ?? 9,
    endHour: a.endHour ?? 18,
    maxJobsPerDay: a.maxJobsPerDay ?? 2,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const toggle = (name, value) => set(name, form[name].includes(value) ? form[name].filter((v) => v !== value) : [...form[name], value].sort());

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    const body = {
      name: form.name,
      email: form.email,
      phone: form.phone,
      skills: form.skills,
      serviceAreas: form.serviceAreas.split(',').map((s) => s.trim()).filter(Boolean),
      availability: { workDays: form.workDays, startHour: Number(form.startHour), endHour: Number(form.endHour), maxJobsPerDay: Number(form.maxJobsPerDay) },
      ...(editing ? {} : { password: form.password }),
    };
    try {
      await api(editing ? `/admin/technicians/${tech._id}` : '/admin/technicians', { method: editing ? 'PATCH' : 'POST', body });
      onSaved(editing ? `${form.name} updated.` : `Technician account for ${form.name} created. Share the starting password with them securely.`);
    } catch (err) {
      // Map nested availability errors (e.g. "availability.workDays") to the field names used here.
      setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k.replace(/^availability\./, ''), v])));
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? `Edit ${tech.name}` : 'Add technician'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert type="error">{message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Full name" name="name" value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} />
          <FormField label="Mobile (WhatsApp)" name="phone" type="tel" placeholder="0300 1234567" value={form.phone} onChange={(e) => set('phone', e.target.value)} error={errors.phone} />
          <FormField label="Email (login)" name="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} error={errors.email} />
          {!editing && (
            <FormField label="Starting password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters with a letter and a number. Share it privately with the technician." value={form.password} onChange={(e) => set('password', e.target.value)} error={errors.password} />
          )}
        </div>

        <fieldset>
          <legend className="field-label">Skills</legend>
          <div className="flex flex-wrap gap-2">
            {SKILLS.map((s) => (
              <label key={s} className={`cursor-pointer rounded-full px-3 py-1.5 text-sm ring-1 transition ${form.skills.includes(s) ? 'bg-leaf-500/15 text-leaf-fg ring-leaf-500/50' : 'text-mist-400 ring-white/10'}`}>
                <input type="checkbox" className="sr-only" checked={form.skills.includes(s)} onChange={() => toggle('skills', s)} />
                {s}
              </label>
            ))}
          </div>
          {errors.skills && <p className="mt-1.5 text-xs text-danger-fg">{errors.skills}</p>}
        </fieldset>

        <FormField
          label="Service areas (comma separated)"
          name="serviceAreas"
          placeholder="e.g. Johar Town, Wapda Town, Bahria Town"
          value={form.serviceAreas}
          onChange={(e) => set('serviceAreas', e.target.value)}
          error={errors.serviceAreas}
        />

        <fieldset>
          <legend className="field-label">Working days</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d, i) => (
              <label key={d} className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ring-1 transition ${form.workDays.includes(i) ? 'bg-leaf-500/15 text-leaf-fg ring-leaf-500/50' : 'text-mist-400 ring-white/10'}`}>
                <input type="checkbox" className="sr-only" checked={form.workDays.includes(i)} onChange={() => toggle('workDays', i)} />
                {d}
              </label>
            ))}
          </div>
          {errors.workDays && <p className="mt-1.5 text-xs text-danger-fg">{errors.workDays}</p>}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Start hour" name="startHour" type="number" min="5" max="20" value={form.startHour} onChange={(e) => set('startHour', e.target.value)} error={errors.startHour} />
          <FormField label="End hour" name="endHour" type="number" min="8" max="23" value={form.endHour} onChange={(e) => set('endHour', e.target.value)} error={errors.endHour} />
          <FormField label="Max jobs per day" name="maxJobsPerDay" type="number" min="1" max="6" value={form.maxJobsPerDay} onChange={(e) => set('maxJobsPerDay', e.target.value)} error={errors.maxJobsPerDay} />
        </div>

        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create technician account'}</button>
      </form>
    </Modal>
  );
}

// Dialog to set a new password for a technician.
function PasswordDialog({ tech, onSaved, onClose }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Saves the new password.
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api(`/admin/technicians/${tech._id}/password`, { method: 'PATCH', body: { password } });
      onSaved(`${data.message} Share it with them privately.`);
    } catch (err) {
      setError(err.fieldErrors?.password || err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reset password for ${tech.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormField label="New password" name="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} hint="At least 8 characters with letters and numbers." />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
      </form>
    </Modal>
  );
}

// Technician cards with edit, reset password and activate / deactivate buttons.
export default function AdminTechnicians() {
  const { data, error, loading, reload } = useApiData('/admin/technicians');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);
  const [statusFilter, setStatusFilter] = useState('active');

  const saved = (text) => {
    setDialog(null);
    setNotice({ type: 'success', text });
    reload();
  };

  async function toggleActive(t) {
    const activate = !t.isActive;
    if (!activate && !window.confirm(`Deactivate ${t.name}? They will not be able to log in or receive new jobs.`)) return;
    try {
      await api(`/admin/technicians/${t._id}`, { method: 'PATCH', body: { isActive: activate } });
      setNotice({ type: 'success', text: `${t.name} ${activate ? 'activated' : 'deactivated'}.` });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  const technicians = data?.technicians || [];
  const shownTechnicians = technicians.filter((technician) => (
    statusFilter === 'all' || (statusFilter === 'active' ? technician.isActive : !technician.isActive)
  ));

  return (
    <div>
      <PageHeader
        label="Team"
        title="Technician management"
        subtitle="Register technicians, maintain their WhatsApp and login details, control availability, and review customer feedback."
        actions={<button className="btn-primary" onClick={() => setDialog({})}><Plus className="h-4 w-4" /> Add technician</button>}
      />
      {notice && <Alert type={notice.type} className="mb-4">{notice.text}</Alert>}
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {technicians.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Technician status">
          {[
            ['active', 'Active', technicians.filter((t) => t.isActive).length],
            ['inactive', 'Removed / inactive', technicians.filter((t) => !t.isActive).length],
            ['all', 'All technicians', technicians.length],
          ].map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={statusFilter === key ? 'btn-primary' : 'btn-ghost'}
              onClick={() => setStatusFilter(key)}
            >
              {label} <span className="opacity-70">({count})</span>
            </button>
          ))}
        </div>
      )}
      {technicians.length === 0 && <EmptyState icon={UserCog} title="No technicians yet" text="Register your first technician to start automatic assignments." />}
      {technicians.length > 0 && shownTechnicians.length === 0 && <EmptyState icon={UserCog} title="No technicians in this group" />}

      <div className="grid gap-5 lg:grid-cols-2">
        {shownTechnicians.map((t) => {
          const a = t.profile?.availability || {};
          const rating = Number(t.profile?.ratingAvg) || 0;
          const ratingCount = Number(t.profile?.ratingCount) || 0;
          return (
            <div key={t._id} className={`card ${t.isActive ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{t.name}</h2>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {t.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Deactivated</Badge>}
                    <Badge tone="sky">{t.upcomingJobs} upcoming job{t.upcomingJobs === 1 ? '' : 's'}</Badge>
                    <Badge tone="orange"><Star className="h-3 w-3 fill-current" /> {rating.toFixed(1)} · {ratingCount} review{ratingCount === 1 ? '' : 's'}</Badge>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2.5 py-1.5" onClick={() => setDialog({ tech: t, password: true })} aria-label={`Reset password for ${t.name}`} title="Reset password"><KeyRound className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 text-sm text-mist-300">
                <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-mist-500" /> {t.email}</p>
                <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-mist-500" /> {formatPhone(t.phone)}</p>
                <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-mist-500" /> {(t.profile?.serviceAreas || []).join(', ') || '—'}</p>
                <p className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-mist-500" />
                  {(a.workDays || []).map((d) => WEEKDAYS[d]).join(', ')} · {a.startHour}:00–{a.endHour}:00 · max {a.maxJobsPerDay}/day
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {(t.profile?.skills || []).map((s) => <Badge key={s} tone="orange">{s}</Badge>)}
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-4">
                <Link className="btn-ghost" to={`/admin/reviews?technician=${t._id}`}>
                  <Star className="h-4 w-4" /> View ratings & complaints
                </Link>
                <button className="btn-ghost" onClick={() => setDialog({ tech: t })}><Pencil className="h-4 w-4" /> Edit details</button>
                <button className="btn-ghost" onClick={() => toggleActive(t)}>
                  <Power className="h-4 w-4" /> {t.isActive ? 'Deactivate' : 'Restore'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {dialog && !dialog.password && <TechnicianForm tech={dialog.tech} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.password && <PasswordDialog tech={dialog.tech} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
