// Technician interface job detail (/technician/jobs/:jobId): customer, address and map link,
// system and parts list, notes and photos. The technician moves the job to "On the way" and
// "In progress", uploads photos (Cloudinary) and marks the installation complete.
import { useState } from 'react';
import { useParams } from 'react-router';
import { CheckCircle2, Camera, MapPin, Navigation, Phone, Play, Send, Upload } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDate, formatDateTime, formatPhone, jobMapUrl, systemName } from '../../lib/format.js';
import { Alert, BackLink, ErrorState, InfoRow, JobStatusBadge, LoadingState, PageHeader } from '../../components/ui.jsx';

const STATUS_BUTTONS = {
  en_route: { label: 'On the way', icon: Navigation },
  in_progress: { label: 'Start job (in progress)', icon: Play },
};

// Status buttons and the "mark complete" form.
function JobActions({ job, nextStatuses, canComplete, onChanged }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState(null);

  // Sends one action to the API and reloads the job afterwards.
  async function run(name, request) {
    setBusy(name);
    setError('');
    try {
      const data = await request();
      if (name === 'complete') setResult(data);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  const setStatus = (status) => run(status, () => api(`/technician/jobs/${job._id}/status`, { method: 'PATCH', body: { status } }));
  const complete = () => {
    if (!window.confirm('Mark this installation as complete? The customer will get the receipt and warranty by email.')) return;
    run('complete', () => api(`/technician/jobs/${job._id}/complete`, { method: 'POST', body: note.trim() ? { note } : {} }));
  };

  return (
    <section className="card space-y-4">
      <h2 className="text-lg font-semibold">Job status</h2>
      {error && <Alert type="error">{error}</Alert>}
      {result && (
        <Alert type="success">
          Installation completed. Receipt {result.order.receiptNo} and the warranty have been sent to the customer.
        </Alert>
      )}
      {job.status === 'completed' && !result && <Alert type="success">This job was completed on {formatDateTime(job.completedAt)}.</Alert>}

      {nextStatuses.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {nextStatuses.map((status) => {
            const { label, icon: Icon } = STATUS_BUTTONS[status];
            return (
              <button key={status} className={status === 'in_progress' ? 'btn-primary' : 'btn-ghost'} onClick={() => setStatus(status)} disabled={Boolean(busy)}>
                <Icon className="h-4 w-4" /> {busy === status ? 'Saving…' : label}
              </button>
            );
          })}
        </div>
      )}

      {canComplete && (
        <div className="space-y-3 border-t border-white/8 pt-4">
          <p className="text-sm text-mist-300">
            When the system is installed and tested: upload at least one photo below, then mark the installation complete. This completes the order,
            uses the reserved stock, activates the warranty and emails the receipt to the customer.
          </p>
          <label htmlFor="complete-note" className="field-label">Final note (optional)</label>
          <textarea id="complete-note" className="input" rows={2} placeholder="e.g. System tested, customer shown the monitoring app" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-primary" onClick={complete} disabled={Boolean(busy) || job.type !== 'installation'}>
            <CheckCircle2 className="h-4 w-4" /> {busy === 'complete' ? 'Completing…' : 'Mark installation complete'}
          </button>
          {!job.photos?.length && <p className="text-xs text-solar-fg">Upload at least one installation photo first.</p>}
        </div>
      )}
    </section>
  );
}

// Work notes list with a form to add one.
function JobNotes({ job, onChanged }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = !['completed', 'cancelled'].includes(job.status);

  // Saves the note and reloads the job.
  async function addNote(e) {
    e.preventDefault();
    if (text.trim().length < 2) return setError('Write a note first');
    setBusy(true);
    setError('');
    try {
      await api(`/technician/jobs/${job._id}/notes`, { method: 'POST', body: { text } });
      setText('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="text-lg font-semibold">Notes</h2>
      {job.notes && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-mist-300"><span className="font-semibold text-white">Admin:</span> {job.notes}</p>}
      {job.workNotes?.length ? (
        <ul className="mt-3 divide-y divide-white/8">
          {job.workNotes.map((n, i) => (
            <li key={i} className="py-2.5 text-sm">
              <p className="text-mist-100">{n.text}</p>
              <p className="text-xs text-mist-500">{n.by?.name || 'You'} · {formatDateTime(n.at)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-mist-400">No notes yet.</p>
      )}
      {open && (
        <form onSubmit={addNote} className="mt-4 space-y-2">
          {error && <Alert type="error">{error}</Alert>}
          <textarea className="input" rows={2} placeholder="e.g. Roof access through the back stairs; extra 10 m DC cable used" value={text} onChange={(e) => setText(e.target.value)} aria-label="New note" />
          <button className="btn-ghost" disabled={busy}><Send className="h-4 w-4" /> {busy ? 'Saving…' : 'Add note'}</button>
        </form>
      )}
    </section>
  );
}

// Photo grid with an upload form (up to 5 images at a time).
function JobPhotos({ job, onChanged }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canUpload = job.status !== 'cancelled';

  // Uploads the chosen photos and reloads the job.
  async function upload(e) {
    e.preventDefault();
    if (!files.length) return setError('Choose at least one photo');
    if (files.length > 5) return setError('Choose at most 5 photos at a time');
    const body = new FormData();
    files.forEach((f) => body.append('photos', f));
    setBusy(true);
    setError('');
    try {
      await api(`/technician/jobs/${job._id}/photos`, { method: 'POST', body });
      setFiles([]);
      e.target.reset();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="text-lg font-semibold">Photos</h2>
      {job.photos?.length ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {job.photos.map((url) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl ring-1 ring-white/10">
              <img src={url} alt="Job photo" className="aspect-square w-full object-cover" loading="lazy" />
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-mist-400">No photos yet.</p>
      )}
      {canUpload && (
        <form onSubmit={upload} className="mt-4 space-y-2">
          {error && <Alert type="error">{error}</Alert>}
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-3 text-sm text-mist-300 hover:border-leaf-500/50">
            <Camera className="h-5 w-5 text-leaf-fg" />
            <span>{files.length ? `${files.length} photo${files.length > 1 ? 's' : ''} chosen` : 'Choose photos (JPG, PNG or WebP, up to 5 MB each)'}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setFiles([...e.target.files])} />
          </label>
          <button className="btn-ghost" disabled={busy || !files.length}><Upload className="h-4 w-4" /> {busy ? 'Uploading…' : 'Upload photos'}</button>
        </form>
      )}
    </section>
  );
}

// Loads the job and shows all its sections.
export default function TechnicianJobDetail() {
  const { jobId } = useParams();
  const { data, error, loading, reload } = useApiData(`/technician/jobs/${jobId}`);
  const job = data?.job;
  const order = job?.order;
  const customer = job?.customer;
  const mapUrl = jobMapUrl(job);

  return (
    <div>
      <BackLink to="/technician/jobs">My jobs</BackLink>
      {loading && !job && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {job && (
        <>
          <PageHeader
            label={job.type === 'installation' ? 'Installation job' : 'Service visit'}
            title={`${order?.orderId || 'Job'} · ${formatDateTime(job.scheduledAt)}`}
            subtitle={`About ${job.durationHours} hours${order ? ` · ${systemName(order)}` : ''}`}
            actions={<JobStatusBadge status={job.status} />}
          />
          <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-6">
              <JobActions job={job} nextStatuses={data.nextStatuses} canComplete={data.canComplete} onChanged={reload} />
              <JobPhotos job={job} onChanged={reload} />
              <JobNotes job={job} onChanged={reload} />
            </div>

            <div className="space-y-6">
              <section className="card">
                <h2 className="text-lg font-semibold">Customer</h2>
                <dl className="mt-3 divide-y divide-white/8">
                  <InfoRow label="Name">{customer?.name}</InfoRow>
                  {customer?.phone && (
                    <InfoRow label="Phone">
                      <a href={`tel:+${customer.phone}`} className="inline-flex items-center gap-1.5 text-leaf-fg hover:underline">
                        <Phone className="h-4 w-4" /> {formatPhone(customer.phone)}
                      </a>
                    </InfoRow>
                  )}
                  <InfoRow label="Address">{job.location?.address || '—'}</InfoRow>
                  {order?.customerNotes && <InfoRow label="Customer notes">{order.customerNotes}</InfoRow>}
                </dl>
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="btn-ghost mt-4">
                    <MapPin className="h-4 w-4" /> Open in Google Maps
                  </a>
                )}
              </section>

              <section className="card">
                <h2 className="text-lg font-semibold">System and parts</h2>
                {order && (
                  <dl className="mt-3 divide-y divide-white/8">
                    <InfoRow label="System">{systemName(order)}</InfoRow>
                    {order.system?.custom ? (
                      <InfoRow label="Design">
                        {order.system.panelCount} × {order.system.panelWatts || 585} W panels · {order.system.inverterLabel}
                      </InfoRow>
                    ) : (
                      order.package && (
                        <InfoRow label="Design">
                          {order.package.panels?.count} × {order.package.panels?.wattage} W panels · {order.package.inverter?.model}
                          {order.package.battery?.capacityKwh ? ` · ${order.package.battery.model}` : ''}
                        </InfoRow>
                      )
                    )}
                    {order.installation?.receiptNo && <InfoRow label="Receipt no.">{order.installation.receiptNo}</InfoRow>}
                    {order.installation?.completedAt && <InfoRow label="Installed on">{formatDate(order.installation.completedAt)}</InfoRow>}
                  </dl>
                )}
                <p className="label-caps mt-5 text-[0.65rem]">Parts to take</p>
                {data.parts.length ? (
                  <ul className="mt-2 divide-y divide-white/8 text-sm">
                    {data.parts.map((p) => (
                      <li key={p.sku} className="flex justify-between gap-4 py-2">
                        <span className="text-mist-200">{p.name}</span>
                        <span className="shrink-0 font-semibold text-white">× {p.quantity}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-mist-400">No parts list for this job.</p>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
