// Customer interface new complaint (/customer/tickets/new?order=SC-…): order, category,
// (&topic=maintenance from the maintenance reminder prefills a maintenance-visit request),
// description and optional photos. The server classifies it (Gemini), checks for an open
// duplicate and shows safety advice when needed.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Camera, Send } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { systemName, TICKET_CATEGORY_LABELS } from '../../lib/format.js';
import { Alert, BackLink, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

// Complaint form.
export default function NewTicket() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const orders = useApiData('/customer/orders');
  const wallet = useApiData('/customer/wallet');
  const maintenance = params.get('topic') === 'maintenance';
  const [form, setForm] = useState({
    orderCode: params.get('order') || '',
    category: maintenance ? 'other' : '',
    description: maintenance ? 'Preventive maintenance visit: please clean the solar panels and check the system (inverter, wiring and connections).' : '',
  });
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const list = orders.data?.orders || [];
  // Pre-select the order from the link, or the only order the customer has.
  const selected = list.find((o) => o.orderId === form.orderCode) || (list.length === 1 ? list[0] : null);

  // Updates one field and clears its error.
  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  // Sends the complaint (multipart, because of the photos).
  async function submit(e) {
    e.preventDefault();
    const clientErrors = {};
    if (!selected) clientErrors.orderId = 'Choose the order this is about';
    if (!form.category) clientErrors.category = 'Choose what the problem is about';
    if (form.description.trim().length < 10) clientErrors.description = 'Describe the problem in a few words (at least 10 characters)';
    if (files.length > 5) clientErrors.photos = 'Choose at most 5 photos';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    const body = new FormData();
    body.append('orderId', selected._id);
    body.append('category', form.category);
    body.append('description', form.description.trim());
    files.forEach((f) => body.append('photos', f));
    setBusy(true);
    setMessage('');
    try {
      const data = await api('/customer/tickets', { method: 'POST', body });
      navigate(`/customer/tickets/${data.ticket.ticketId}`, { state: { justCreated: true, duplicate: data.duplicate, message: data.message } });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <div>
      <BackLink to="/customer/tickets">Support tickets</BackLink>
      <PageHeader label="Support" title="Report a problem" subtitle="Tell us what is wrong. If there are sparks, smoke or a burning smell, switch off the solar system first and keep away from it." />
      {orders.loading && <LoadingState />}
      {orders.error && <ErrorState error={orders.error} onRetry={orders.reload} />}
      {wallet.error && <ErrorState error={wallet.error} onRetry={wallet.reload} />}
      {orders.data && list.length === 0 && (
        <Alert type="info">
          You have no orders yet. <Link to="/customer/quote" className="font-semibold underline">Get a quote</Link> first.
        </Alert>
      )}
      {wallet.data?.wallet?.overdueAmount > 0 && (
        <Alert type="info" className="mb-5 max-w-3xl">
          A payment on your account is overdue. Please pay it before submitting a normal complaint. Safety problems (sparks, smoke, burning smell, electric shock) can always be reported below. <Link to="/customer/wallet" className="font-semibold underline">Open wallet</Link>
        </Alert>
      )}
      {list.length > 0 && wallet.data?.wallet && (
        <form onSubmit={submit} className="card max-w-3xl space-y-5" noValidate>
          {message && <Alert type="error">{message}</Alert>}

          <div>
            <label htmlFor="field-order" className="field-label">Which system is this about?</label>
            <select id="field-order" className={`input ${errors.orderId ? 'input-error' : ''}`} value={selected?.orderId || ''} onChange={(e) => set('orderCode', e.target.value)}>
              <option value="">Choose an order</option>
              {list.map((o) => (
                <option key={o._id} value={o.orderId}>
                  {o.orderId} · {systemName(o)}
                </option>
              ))}
            </select>
            {errors.orderId && <p className="mt-1.5 text-xs text-danger-fg">{errors.orderId}</p>}
          </div>

          <div>
            <span className="field-label">What is the problem?</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(TICKET_CATEGORY_LABELS).map(([key, label]) => (
                <label
                  key={key}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${form.category === key ? 'border-leaf-500/50 bg-leaf-500/10 text-white' : 'border-white/10 text-mist-300 hover:border-white/20'}`}
                >
                  <input type="radio" name="category" className="accent-[#10B981]" checked={form.category === key} onChange={() => set('category', key)} />
                  {label}
                </label>
              ))}
            </div>
            {errors.category && <p className="mt-1.5 text-xs text-danger-fg">{errors.category}</p>}
          </div>

          <div>
            <label htmlFor="field-description" className="field-label">Describe what happened</label>
            <textarea
              id="field-description"
              rows={5}
              className={`input ${errors.description ? 'input-error' : ''}`}
              placeholder="e.g. Since Monday the inverter shows error E-21 and the app shows no generation."
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
            {errors.description && <p className="mt-1.5 text-xs text-danger-fg">{errors.description}</p>}
          </div>

          <div>
            <span className="field-label">Photos (optional, up to 5)</span>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-3 text-sm text-mist-300 hover:border-leaf-500/50">
              <Camera className="h-5 w-5 text-leaf-fg" />
              <span>{files.length ? `${files.length} photo${files.length > 1 ? 's' : ''} chosen` : 'Add photos of the inverter screen, panels or the problem (JPG, PNG or WebP)'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setFiles([...e.target.files])} />
            </label>
            {errors.photos && <p className="mt-1.5 text-xs text-danger-fg">{errors.photos}</p>}
          </div>

          <button className="btn-primary" disabled={busy}>
            <Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Send to support'}
          </button>
        </form>
      )}
    </div>
  );
}
