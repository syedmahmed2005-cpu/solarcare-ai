// Public Smart Requirement Form (/estimate): sends the inputs to the estimator API and shows
// the "Recommended" and "Best within your budget" cards. Customers can save or order either
// card; guests save their choice after logging in or registering.
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Calculator, Save, Minus, Plus, LogIn, ShoppingCart } from 'lucide-react';
import FormField from '../../components/FormField.jsx';
import EstimateResult from '../../components/EstimateResult.jsx';
import { Alert, LoadingState, ErrorState } from '../../components/ui.jsx';
import { api, useApiData } from '../../lib/api.js';
import { setPendingQuote } from '../../lib/pendingQuote.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { PROPERTY_LABELS } from '../../lib/format.js';

const INITIAL = {
  propertyType: 'house',
  location: '',
  monthlyUnits: '',
  acs: 1,
  fans: 4,
  otherAppliances: ['lights', 'fridge'],
  roofAreaSqft: '',
  budget: '',
};

// Number box with − and + buttons (ACs, fans).
function Stepper({ label, name, value, onChange, max }) {
  const set = (v) => onChange(name, Math.max(0, Math.min(max, v)));
  return (
    <div>
      <span className="field-label">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-ghost h-11 w-11 p-0" onClick={() => set(value - 1)} aria-label={`Fewer ${label}`}>
          <Minus className="h-4 w-4" />
        </button>
        <input
          className="input w-20 text-center"
          inputMode="numeric"
          aria-label={label}
          value={value}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)}
        />
        <button type="button" className="btn-ghost h-11 w-11 p-0" onClick={() => set(value + 1)} aria-label={`More ${label}`}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// Smart Requirement Form (CLAUDE.md sections 5 and 7).
export default function Estimate() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const cfg = useApiData('/estimator/config');
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const [lastInputs, setLastInputs] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(''); // e.g. 'budget-order' while that button is busy
  const resultRef = useRef(null);

  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const onInput = (e) => setField(e.target.name, e.target.value);
  const toggleAppliance = (key) =>
    setField('otherAppliances', form.otherAppliances.includes(key) ? form.otherAppliances.filter((k) => k !== key) : [...form.otherAppliances, key]);

  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    if (!form.monthlyUnits) return setErrors({ monthlyUnits: 'Enter your average monthly units (from your electricity bill)' });
    setBusy(true);
    try {
      const data = await api('/estimator/estimate', { method: 'POST', body: form });
      setResult(data.result);
      setLastInputs(data.inputs);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Saves the quote with the chosen card; then = 'order' opens the order form, 'save' the quotes page.
  async function saveQuote(option, then) {
    setSaveError('');
    if (!user) {
      // Keep the inputs and the card; the customer Quote page saves them right after login/registration.
      setPendingQuote({ ...lastInputs, option: option.key });
      navigate('/login', { state: { from: '/customer/quote', reason: 'save-quote' } });
      return;
    }
    setSaving(`${option.key}-${then}`);
    try {
      const data = await api('/customer/quotes', { method: 'POST', body: { ...lastInputs, option: option.key } });
      navigate(then === 'order' ? `/customer/orders/new?quote=${data.quote._id}` : `/customer/quote?saved=${data.quote._id}`);
    } catch (err) {
      setSaveError(err.message);
      setSaving('');
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Buttons under each option card.
  function cardActions(option) {
    if (!canSave) return null;
    if (!user) {
      return (
        <>
          <button className="btn-primary" onClick={() => saveQuote(option, 'save')}>
            <LogIn className="h-4 w-4" /> Log in to save or order
          </button>
          <Link
            to="/register"
            state={{ from: '/customer/quote' }}
            onClick={() => setPendingQuote({ ...lastInputs, option: option.key })}
            className="btn-ghost"
          >
            New here? Register
          </Link>
        </>
      );
    }
    return (
      <>
        <button className="btn-primary" onClick={() => saveQuote(option, 'order')} disabled={Boolean(saving)}>
          <ShoppingCart className="h-4 w-4" /> {saving === `${option.key}-order` ? 'Saving…' : 'Order this system'}
        </button>
        <button className="btn-ghost" onClick={() => saveQuote(option, 'save')} disabled={Boolean(saving)}>
          <Save className="h-4 w-4" /> {saving === `${option.key}-save` ? 'Saving…' : 'Save quote'}
        </button>
      </>
    );
  }

  const appliances = cfg.data?.config?.appliances || [];
  const canSave = !user || user.role === 'customer';

  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <div className="max-w-2xl">
        <p className="label-caps">Smart requirement form</p>
        <h1 className="accent-underline mt-3 text-4xl font-semibold">Get your solar estimate</h1>
        <p className="mt-5 text-mist-300">
          Tell us about your electricity use. We recommend a system size and an approximate price, and show exactly how we
          calculated it.
        </p>
      </div>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[1fr_1.1fr]">
        <form onSubmit={onSubmit} className="card space-y-5" noValidate>
          {message && <Alert type="error">{message}</Alert>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="field-propertyType" className="field-label">Property type</label>
              <select id="field-propertyType" name="propertyType" className="input" value={form.propertyType} onChange={onInput}>
                {Object.entries(PROPERTY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <FormField label="Location (area, city)" name="location" placeholder="e.g. Johar Town, Lahore" value={form.location} onChange={onInput} error={errors.location} />
          </div>

          <FormField
            label="Average monthly units (kWh)"
            name="monthlyUnits"
            type="number"
            inputMode="numeric"
            min="50"
            placeholder="e.g. 600"
            hint="Find this on your electricity bill. Use a summer month or the yearly average."
            value={form.monthlyUnits}
            onChange={onInput}
            error={errors.monthlyUnits}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Stepper label="Air conditioners" name="acs" value={form.acs} onChange={setField} max={30} />
            <Stepper label="Ceiling fans" name="fans" value={form.fans} onChange={setField} max={100} />
          </div>

          <fieldset>
            <legend className="field-label">Other appliances you use</legend>
            {cfg.loading && <p className="text-sm text-mist-500">Loading…</p>}
            {cfg.error && <ErrorState error={cfg.error} onRetry={cfg.reload} />}
            <div className="grid gap-2 sm:grid-cols-2">
              {appliances.map((a) => {
                const checked = form.otherAppliances.includes(a.key);
                return (
                  <label
                    key={a.key}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                      checked ? 'border-leaf-500/50 bg-leaf-500/10 text-white' : 'border-white/10 text-mist-300 hover:border-white/20'
                    }`}
                  >
                    <input type="checkbox" className="h-4 w-4 accent-[#10B981]" checked={checked} onChange={() => toggleAppliance(a.key)} />
                    <span className="flex-1">{a.label}</span>
                    <span className="text-xs text-mist-500">{a.kw} kW</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Usable roof area (sq ft) — optional" name="roofAreaSqft" type="number" inputMode="numeric" placeholder="e.g. 400" value={form.roofAreaSqft} onChange={onInput} error={errors.roofAreaSqft} />
            <FormField label="Budget (PKR) — optional" name="budget" type="number" inputMode="numeric" placeholder="e.g. 1200000" value={form.budget} onChange={onInput} error={errors.budget} />
          </div>

          <button type="submit" className="btn-primary w-full py-3" disabled={busy}>
            <Calculator className="h-4 w-4" /> {busy ? 'Calculating…' : 'Calculate my system'}
          </button>
        </form>

        <div ref={resultRef} className="scroll-mt-24">
          {busy && !result && <LoadingState label="Calculating…" />}
          {result ? (
            <>
              {saveError && (
                <div className="mb-4">
                  <Alert type="error">{saveError}</Alert>
                </div>
              )}
              <EstimateResult result={result} renderActions={cardActions} />
              {!canSave && <p className="mt-4 text-sm text-mist-400">Log in with a customer account to save quotes and order.</p>}
            </>
          ) : (
            !busy && (
              <div className="card flex min-h-80 flex-col items-center justify-center text-center">
                <Calculator className="h-10 w-10 text-solar-fg" />
                <p className="mt-4 font-display text-lg font-semibold text-white">Your result appears here</p>
                <p className="mt-2 max-w-sm text-sm text-mist-400">Fill in the form and press “Calculate my system”.</p>
              </div>
            )
          )}
        </div>
      </div>
    </section>
  );
}
