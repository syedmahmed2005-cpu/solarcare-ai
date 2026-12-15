// Admin interface settings (/admin/settings): advance %, bank details, WhatsApp numbers,
// admin notification email, and package prices / visibility.
import { useEffect, useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatPKR } from '../../lib/format.js';
import FormField from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, Badge } from '../../components/ui.jsx';

// Shows "923001234567" as "03001234567" in the form.
const toLocalPhone = (p) => (p && /^92\d{10}$/.test(p) ? `0${p.slice(2)}` : p || '');

// Standard inverter sizes priced in the estimator (same list as server services/estimator.js).
const INVERTER_SIZES = [3, 5, 8, 10, 12];
// Warranty parts and their labels (same keys as the server warrantyYears setting).
const WARRANTY_PARTS = [
  ['panels', 'Solar panels'],
  ['inverter', 'Inverter'],
  ['battery', 'Battery'],
  ['installation', 'Installation work'],
];

// Form for advance %, contacts, admin email, estimator pricing and bank accounts.
function GeneralSettings({ settings, onSaved }) {
  const [form, setForm] = useState(() => ({
    advancePaymentPercent: settings.advancePaymentPercent,
    electricityRatePerUnit: settings.electricityRatePerUnit,
    panelWattage: settings.panelWattage,
    maxDcAcRatio: settings.maxDcAcRatio,
    minBestValueSavingPct: settings.minBestValueSavingPct,
    panelRatePerKw: settings.panelRatePerKw,
    installationFee: settings.installationFee,
    inverterPrices: { ...settings.inverterPrices },
    warrantyYears: { ...settings.warrantyYears },
    ticketOverdueHours: settings.ticketOverdueHours,
    supportWhatsapp: toLocalPhone(settings.supportWhatsapp),
    adminWhatsapp: toLocalPhone(settings.adminWhatsapp),
    adminNotificationEmail: settings.adminNotificationEmail,
    paymentAccounts: settings.paymentAccounts?.length ? settings.paymentAccounts : [{ method: 'Bank transfer', title: '', account: '', iban: '' }],
  }));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  // Changes the price of one standard inverter size.
  const setInverterPrice = (kw, value) => {
    set('inverterPrices', { ...form.inverterPrices, [kw]: value });
    setErrors((e) => ({ ...e, [`inverterPrices.${kw}`]: undefined }));
  };
  const setAccount = (i, key, value) => {
    set('paymentAccounts', form.paymentAccounts.map((a, j) => (j === i ? { ...a, [key]: value } : a)));
    setErrors((e) => ({ ...e, [`paymentAccounts.${i}.${key}`]: undefined }));
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const data = await api('/admin/settings', {
        method: 'PUT',
        body: { ...form, paymentAccounts: form.paymentAccounts.filter((a) => a.method || a.title || a.account || a.iban) },
      });
      setMessage({ type: 'success', text: 'Settings saved. The new advance percentage applies to new orders.' });
      onSaved(data.settings);
    } catch (err) {
      setErrors(err.fieldErrors);
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-6" noValidate>
      <h2 className="text-lg font-semibold">Payments & contacts</h2>
      {message && <Alert type={message.type}>{message.text}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Advance payment (%)" name="advancePaymentPercent" type="number" min="20" max="25" value={form.advancePaymentPercent} onChange={(e) => set('advancePaymentPercent', e.target.value)} error={errors.advancePaymentPercent} hint="Choose 20–25%. Applies only to orders placed after saving." />
        <FormField label="Ticket overdue after (hours)" name="ticketOverdueHours" type="number" min="1" max="720" value={form.ticketOverdueHours} onChange={(e) => set('ticketOverdueHours', e.target.value)} error={errors.ticketOverdueHours} hint="Open or in-review tickets older than this are flagged; n8n sends the alerts." />
        <FormField label="Admin notification email" name="adminNotificationEmail" type="email" value={form.adminNotificationEmail} onChange={(e) => set('adminNotificationEmail', e.target.value)} error={errors.adminNotificationEmail} hint="Receives alerts such as new payment proofs." />
        <FormField label="Support WhatsApp" name="supportWhatsapp" type="tel" placeholder="0300 1234567" value={form.supportWhatsapp} onChange={(e) => set('supportWhatsapp', e.target.value)} error={errors.supportWhatsapp} hint="Shown on the website; receives escalations." />
        <FormField label="Admin WhatsApp" name="adminWhatsapp" type="tel" placeholder="0300 1234567" value={form.adminWhatsapp} onChange={(e) => set('adminWhatsapp', e.target.value)} error={errors.adminWhatsapp} hint="Receives daily summaries." />
      </div>

      <fieldset>
        <legend className="field-label">Estimator pricing</legend>
        <p className="mb-3 text-sm text-mist-400">A system is a whole number of panels. Price = system kW × panel rate + inverter price + installation fee. Applies to new estimates and orders.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Panel wattage (W)" name="panelWattage" type="number" min="100" max="1000" step="5" value={form.panelWattage} onChange={(e) => set('panelWattage', e.target.value)} error={errors.panelWattage} hint="Per panel; system kW = panels × watts." />
          <FormField label="Max DC/AC ratio" name="maxDcAcRatio" type="number" min="1" max="1.5" step="0.01" value={form.maxDcAcRatio} onChange={(e) => set('maxDcAcRatio', e.target.value)} error={errors.maxDcAcRatio} hint="1.10 = panels up to 10% above the inverter rating." />
          <FormField label="Best value: min saving (%)" name="minBestValueSavingPct" type="number" min="0" max="50" step="1" value={form.minBestValueSavingPct} onChange={(e) => set('minBestValueSavingPct', e.target.value)} error={errors.minBestValueSavingPct} hint="Show Best value only if at least this much cheaper." />
          <FormField label="Panel rate (Rs per kW)" name="panelRatePerKw" type="number" min="10000" step="1000" value={form.panelRatePerKw} onChange={(e) => set('panelRatePerKw', e.target.value)} error={errors.panelRatePerKw} hint="Panels, structure, cabling and protection." />
          <FormField label="Installation fee (Rs)" name="installationFee" type="number" min="0" step="1000" value={form.installationFee} onChange={(e) => set('installationFee', e.target.value)} error={errors.installationFee} hint="Per system." />
          <FormField label="Electricity rate (Rs per unit)" name="electricityRatePerUnit" type="number" min="1" max="500" step="0.5" value={form.electricityRatePerUnit} onChange={(e) => set('electricityRatePerUnit', e.target.value)} error={errors.electricityRatePerUnit} hint="For monthly savings and payback." />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {INVERTER_SIZES.map((kw) => (
            <FormField
              key={kw}
              label={`${kw} kW inverter (Rs)`}
              name={`inverter-${kw}`}
              type="number"
              min="10000"
              step="1000"
              value={form.inverterPrices[kw] ?? ''}
              onChange={(e) => setInverterPrice(kw, e.target.value)}
              error={errors[`inverterPrices.${kw}`]}
            />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="field-label">Warranty periods (years)</legend>
        <p className="mb-3 text-sm text-mist-400">Activated automatically when a technician completes an installation.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WARRANTY_PARTS.map(([part, label]) => (
            <FormField
              key={part}
              label={label}
              name={`warranty-${part}`}
              type="number"
              min="0"
              max="30"
              value={form.warrantyYears[part] ?? ''}
              onChange={(e) => {
                set('warrantyYears', { ...form.warrantyYears, [part]: e.target.value });
                setErrors((er) => ({ ...er, [`warrantyYears.${part}`]: undefined }));
              }}
              error={errors[`warrantyYears.${part}`]}
            />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="field-label">Bank details for the advance payment</legend>
        <div className="space-y-3">
          {form.paymentAccounts.map((a, i) => (
            <div key={i} className="grid gap-3 rounded-xl border border-white/8 p-3 sm:grid-cols-2 lg:grid-cols-[0.8fr_1fr_1fr_1.4fr_auto] lg:items-end">
              <FormField label="Method" name={`method-${i}`} placeholder="Bank transfer" value={a.method} onChange={(e) => setAccount(i, 'method', e.target.value)} error={errors[`paymentAccounts.${i}.method`]} />
              <FormField label="Account title" name={`title-${i}`} placeholder="SolarCare Pvt Ltd" value={a.title} onChange={(e) => setAccount(i, 'title', e.target.value)} error={errors[`paymentAccounts.${i}.title`]} />
              <FormField label="Account number" name={`account-${i}`} placeholder="00000000000000" value={a.account} onChange={(e) => setAccount(i, 'account', e.target.value)} error={errors[`paymentAccounts.${i}.account`]} />
              <FormField label="IBAN (optional)" name={`iban-${i}`} placeholder="PK00 XXXX 0000 0000 0000 0000" value={a.iban || ''} onChange={(e) => setAccount(i, 'iban', e.target.value)} error={errors[`paymentAccounts.${i}.iban`]} />
              <button type="button" className="btn-ghost h-11 px-3" onClick={() => set('paymentAccounts', form.paymentAccounts.filter((_, j) => j !== i))} aria-label={`Remove account ${i + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        {form.paymentAccounts.length < 5 && (
          <button type="button" className="btn-ghost mt-3" onClick={() => set('paymentAccounts', [...form.paymentAccounts, { method: '', title: '', account: '', iban: '' }])}>
            <Plus className="h-4 w-4" /> Add account
          </button>
        )}
      </fieldset>

      <button className="btn-primary" disabled={busy}><Save className="h-4 w-4" /> {busy ? 'Saving…' : 'Save settings'}</button>
    </form>
  );
}

// One package row with its price input and show/hide button.
function PackageRow({ pkg, onSaved }) {
  const [price, setPrice] = useState(String(pkg.price));
  const [state, setState] = useState({ busy: false, error: '' });
  useEffect(() => setPrice(String(pkg.price)), [pkg.price]);

  async function save(body) {
    setState({ busy: true, error: '' });
    try {
      const data = await api(`/admin/packages/${pkg._id}`, { method: 'PATCH', body });
      onSaved(data.package);
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: err.fieldErrors.price || err.message });
    }
  }

  const changed = Number(price) !== pkg.price;
  return (
    <tr>
      <td data-label="Package" className="px-5 py-3">
        <span className="font-medium text-white">{pkg.name}</span>
        <span className="block text-xs text-mist-500">{pkg.capacityKw} kW · {pkg.systemType}</span>
      </td>
      <td data-label="Price (PKR)" className="px-5 py-3">
        <div className="flex items-center gap-2">
          <input className={`input w-40 ${state.error ? 'input-error' : ''}`} type="number" min="10000" step="1000" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Price for ${pkg.name}`} />
          <button className="btn-primary px-3 py-2" disabled={!changed || state.busy} onClick={() => save({ price: Number(price) })}>{state.busy ? '…' : 'Save'}</button>
        </div>
        {state.error ? <p className="mt-1 text-xs text-danger-fg">{state.error}</p> : <p className="mt-1 text-xs text-mist-500">Now {formatPKR(pkg.price)}</p>}
      </td>
      <td data-label="On website" className="px-5 py-3">
        <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => save({ active: !pkg.active })} disabled={state.busy}>
          {pkg.active ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Hidden</Badge>}
          <span className="ml-1">{pkg.active ? 'Hide' : 'Show'}</span>
        </button>
      </td>
    </tr>
  );
}

// Loads the settings and package list for the two sections.
export default function AdminSettings() {
  const { data, error, loading, reload } = useApiData('/admin/settings');
  const [packages, setPackages] = useState(null);
  const list = packages || data?.packages || [];

  return (
    <div className="space-y-8">
      <PageHeader label="Settings" title="Business settings" subtitle="Changes apply immediately across the website, emails and new orders." />
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <>
          <GeneralSettings settings={data.settings} onSaved={() => {}} />
          <section className="sc-mobile-table card overflow-x-auto p-0">
            <div className="px-6 pt-6">
              <h2 className="text-lg font-semibold">Package prices</h2>
              <p className="mt-1 text-sm text-mist-400">New prices are used for new estimates and orders; existing orders keep their price.</p>
            </div>
            <table className="mt-4 w-full min-w-[620px] text-left text-sm">
              <thead className="border-y border-white/8 text-xs uppercase tracking-wider text-mist-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Package</th>
                  <th className="px-5 py-3 font-semibold">Price (PKR)</th>
                  <th className="px-5 py-3 font-semibold">On website</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {list.map((p) => (
                  <PackageRow key={p._id} pkg={p} onSaved={(updated) => setPackages(list.map((x) => (x._id === updated._id ? { ...x, ...updated } : x)))} />
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
