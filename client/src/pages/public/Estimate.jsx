// Public Smart Requirement Form (/estimate): sends the inputs to the estimator API and shows
// the "Recommended" and "Best within your budget" cards. Customers can save or order either
// card; guests save their choice after logging in or registering.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  AirVent, Calculator, Check, CookingPot, Droplets, Fan, Flame, Grid3X3, Home,
  Laptop, Lightbulb, LogIn, MapPin, Minus, Plus, Refrigerator, Ruler, Save,
  ShoppingCart, Snowflake, Sparkles, Tv, Wallet, WashingMachine, Zap,
} from 'lucide-react';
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

const APPLIANCE_ICONS = {
  lights: Lightbulb,
  fridge: Refrigerator,
  deep_freezer: Snowflake,
  tv: Tv,
  computer: Laptop,
  washing_machine: WashingMachine,
  water_pump: Droplets,
  iron: Zap,
  microwave: CookingPot,
  electric_geyser: Flame,
};

// Number box with − and + buttons (ACs, fans).
function Stepper({ label, name, value, onChange, max, icon: Icon }) {
  const set = (v) => onChange(name, Math.max(0, Math.min(max, v)));
  return (
    <div>
      <span className="field-label flex items-center gap-2">{Icon && <Icon className="h-4 w-4 text-leaf-fg" />}{label}</span>
      <div className="flex items-center gap-1 rounded-xl border border-white/8 bg-navy-950/45 p-1">
        <button type="button" className="btn-ghost h-9 w-9 rounded-lg p-0" onClick={() => set(value - 1)} aria-label={`Fewer ${label}`}>
          <Minus className="h-4 w-4" />
        </button>
        <input
          className="min-w-0 flex-1 border-0 bg-transparent text-center font-display font-semibold text-white outline-none"
          inputMode="numeric"
          aria-label={label}
          value={value}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)}
        />
        <button type="button" className="btn-ghost h-9 w-9 rounded-lg p-0" onClick={() => set(value + 1)} aria-label={`More ${label}`}>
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
  const [previewing, setPreviewing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(''); // e.g. 'budget-order' while that button is busy
  const resultRef = useRef(null);
  const previewRequest = useRef(0);

  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const onInput = (e) => setField(e.target.name, e.target.value);
  const toggleAppliance = (key) =>
    setField('otherAppliances', form.otherAppliances.includes(key) ? form.otherAppliances.filter((k) => k !== key) : [...form.otherAppliances, key]);

  // Recalculates after a short pause while the visitor edits; it never saves a quote.
  useEffect(() => {
    if (Number(form.monthlyUnits) < 50) {
      setPreviewing(false);
      setResult(null);
      setLastInputs(null);
      return undefined;
    }
    const request = ++previewRequest.current;
    setPreviewing(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api('/estimator/estimate', { method: 'POST', body: form });
        if (request !== previewRequest.current) return;
        setResult(data.result);
        setLastInputs(data.inputs);
        setMessage('');
      } catch {
        // Partial optional values may be temporarily invalid while typing; explicit Calculate
        // still shows the server's field-level error instead of interrupting live editing.
      } finally {
        if (request === previewRequest.current) setPreviewing(false);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [form]);

  async function onSubmit(e) {
    e.preventDefault();
    ++previewRequest.current;
    setPreviewing(false);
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
    <section className="sc-estimate relative isolate overflow-hidden px-4 py-10 sm:px-6 sm:py-14">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(circle_at_78%_10%,rgba(34,197,94,0.18),transparent_42%),radial-gradient(circle_at_18%_0%,rgba(245,158,11,0.10),transparent_38%)]" />
      <div className="mx-auto max-w-[1500px]">
      <div className="sc-estimate-intro max-w-4xl">
        <p className="label-caps flex items-center gap-2"><Sparkles className="h-4 w-4" />Smart solar planning</p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight sm:text-5xl">Design a system around <span className="text-gradient-care">your real energy use</span></h1>
        <p className="mt-4 max-w-3xl text-base text-mist-300 sm:text-lg">
          Add your monthly usage and home details to compare a practical system size, expected generation, savings and price in one clear view.
        </p>
        <div className="sc-estimate-benefits mt-5 flex flex-wrap gap-2 text-sm text-mist-300">
          <span className="rounded-full border border-leaf-500/20 bg-leaf-500/8 px-3 py-1.5">Real component sizing</span>
          <span className="rounded-full border border-leaf-500/20 bg-leaf-500/8 px-3 py-1.5">Budget-aware options</span>
          <span className="rounded-full border border-leaf-500/20 bg-leaf-500/8 px-3 py-1.5">Transparent assumptions</span>
        </div>
        <ol className="sc-estimate-steps mt-7 grid max-w-3xl grid-cols-3 overflow-hidden rounded-2xl border border-white/10 bg-navy-950/35 text-left">
          {[
            ['1', 'Add usage', 'Bill and property'],
            ['2', 'Compare options', 'Live recommendation'],
            ['3', 'Save or order', 'Continue securely'],
          ].map(([number, title, detail], index) => (
            <li key={number} className={`flex min-w-0 items-center gap-2.5 px-3 py-3 sm:px-4 ${index ? 'border-l border-white/8' : ''}`}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-leaf-500/12 text-xs font-bold text-leaf-fg">{number}</span>
              <span className="min-w-0"><strong className="block truncate text-xs text-white sm:text-sm">{title}</strong><span className="hidden text-xs text-mist-500 sm:block">{detail}</span></span>
            </li>
          ))}
        </ol>
      </div>

      <div className="sc-estimate-workspace mt-8 grid items-start gap-6 xl:grid-cols-[minmax(520px,0.84fr)_minmax(0,1.16fr)]">
        <form onSubmit={onSubmit} className="card relative space-y-4 overflow-hidden border-leaf-500/25 p-4 sm:p-5" noValidate>
          <div className="pointer-events-none absolute -left-20 top-20 h-52 w-52 rounded-full bg-leaf-500/8 blur-3xl" />
          <div className="relative flex items-start gap-3 border-b border-white/8 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-500/12 text-leaf-fg"><Grid3X3 className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1"><h2 className="text-base font-semibold max-sm:pr-16 sm:text-lg">Home & energy details</h2><p className="mt-0.5 text-xs text-mist-400 sm:text-sm">Enter at least 50 monthly units to start the automatic preview. Calculate confirms the final inputs.</p></div>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-leaf-500/25 bg-leaf-500/8 px-2.5 max-sm:absolute max-sm:right-0 max-sm:top-0 py-1 text-[0.68rem] font-semibold text-leaf-fg"><i className={`h-1.5 w-1.5 rounded-full bg-leaf-500 ${previewing ? 'animate-pulse' : ''}`} />Live</span>
          </div>
          {message && <Alert type="error">{message}</Alert>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="field-propertyType" className="field-label flex items-center gap-2"><Home className="h-4 w-4 text-leaf-fg" />Property type</label>
              <select id="field-propertyType" name="propertyType" className="input h-10 py-0" value={form.propertyType} onChange={onInput}>
                {Object.entries(PROPERTY_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="field-location" className="field-label flex items-center gap-2"><MapPin className="h-4 w-4 text-leaf-fg" />Location (area, city)</label>
              <input id="field-location" className={`input h-10 py-0 ${errors.location ? 'input-error' : ''}`} name="location" placeholder="e.g. Johar Town, Lahore" value={form.location} onChange={onInput} />
              {errors.location && <p className="mt-1.5 text-xs text-danger-fg">{errors.location}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="field-monthlyUnits" className="field-label flex items-center gap-2"><Zap className="h-4 w-4 text-leaf-fg" />Average monthly units (kWh)</label>
            <div className="relative"><input id="field-monthlyUnits" className={`input h-10 py-0 pr-24 ${errors.monthlyUnits ? 'input-error' : ''}`} name="monthlyUnits" type="number" inputMode="numeric" min="50" placeholder="e.g. 600" value={form.monthlyUnits} onChange={onInput} /><span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xs text-mist-500">kWh / month</span></div>
            {errors.monthlyUnits ? <p className="mt-1.5 text-xs text-danger-fg">{errors.monthlyUnits}</p> : <p className="mt-1.5 text-xs text-mist-500">Use a summer bill or your yearly monthly average.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Stepper label="Air conditioners" name="acs" value={form.acs} onChange={setField} max={30} icon={AirVent} />
            <Stepper label="Ceiling fans" name="fans" value={form.fans} onChange={setField} max={100} icon={Fan} />
          </div>

          <fieldset>
            <legend className="field-label flex items-center gap-2"><Grid3X3 className="h-4 w-4 text-leaf-fg" />Other appliances you use</legend>
            <p className="mb-3 text-xs text-mist-500">Select appliances used regularly at your property.</p>
            {cfg.loading && <p className="text-sm text-mist-500">Loading…</p>}
            {cfg.error && <ErrorState error={cfg.error} onRetry={cfg.reload} />}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {appliances.map((a) => {
                const checked = form.otherAppliances.includes(a.key);
                const ApplianceIcon = APPLIANCE_ICONS[a.key] || Zap;
                return (
                  <label
                    key={a.key}
                    data-selected={checked ? 'true' : 'false'}
                    className={`sc-appliance group relative flex min-h-20 cursor-pointer flex-col items-start justify-between gap-1 rounded-xl border p-2.5 text-xs transition ${
                      checked ? 'border-leaf-500/60 bg-linear-to-br from-leaf-500/16 to-leaf-600/5 text-white shadow-sm shadow-leaf-500/10' : 'border-white/10 bg-navy-950/25 text-mist-300 hover:border-white/20'
                    }`}
                  >
                    <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleAppliance(a.key)} />
                    <span className={`absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full border ${checked ? 'border-leaf-500 bg-leaf-500 text-ink' : 'border-white/25'}`}>{checked && <Check className="h-3 w-3" />}</span>
                    <ApplianceIcon className={`h-5 w-5 ${checked ? 'text-leaf-fg' : 'text-mist-400'}`} />
                    <span className="pr-3 font-medium leading-tight">{a.label}</span>
                    <span className="text-[0.68rem] text-mist-500">{a.kw} kW</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="field-roofAreaSqft" className="field-label flex items-center gap-2"><Ruler className="h-4 w-4 text-leaf-fg" />Roof area <span className="text-mist-500">(optional)</span></label><div className="relative"><input id="field-roofAreaSqft" className={`input h-10 py-0 pr-16 ${errors.roofAreaSqft ? 'input-error' : ''}`} name="roofAreaSqft" type="number" inputMode="numeric" placeholder="e.g. 400" value={form.roofAreaSqft} onChange={onInput} /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-mist-500">sq ft</span></div>{errors.roofAreaSqft && <p className="mt-1.5 text-xs text-danger-fg">{errors.roofAreaSqft}</p>}</div>
            <div><label htmlFor="field-budget" className="field-label flex items-center gap-2"><Wallet className="h-4 w-4 text-leaf-fg" />Budget <span className="text-mist-500">(optional)</span></label><div className="relative"><input id="field-budget" className={`input h-10 py-0 pr-14 ${errors.budget ? 'input-error' : ''}`} name="budget" type="number" inputMode="numeric" placeholder="e.g. 1,200,000" value={form.budget} onChange={onInput} /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-mist-500">PKR</span></div>{errors.budget && <p className="mt-1.5 text-xs text-danger-fg">{errors.budget}</p>}</div>
          </div>

          <button type="submit" className="btn-primary w-full py-3.5 text-base" disabled={busy}>
            <Calculator className="h-4 w-4" /> {busy ? 'Calculating…' : 'Calculate my system'}
          </button>
        </form>

        <div ref={resultRef} className="scroll-mt-24 xl:sticky xl:top-24">
          {previewing && result && <div className="mb-2 flex justify-end"><span className="flex items-center gap-2 rounded-full border border-leaf-500/25 bg-navy-950/70 px-3 py-1.5 text-xs text-leaf-fg"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-leaf-500" />Updating recommendation…</span></div>}
          {busy && !result && <LoadingState label="Calculating…" />}
          {result ? (
            <>
              {saveError && (
                <div className="mb-4">
                  <Alert type="error">{saveError}</Alert>
                </div>
              )}
              <EstimateResult result={result} renderActions={cardActions} showChart />
              {!canSave && <p className="mt-4 text-sm text-mist-400">Log in with a customer account to save quotes and order.</p>}
            </>
          ) : (
            !busy && (
              <div className="card relative flex min-h-[420px] flex-col items-center justify-center overflow-hidden border-leaf-500/15 text-center sm:min-h-[520px]">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(34,197,94,0.16),transparent_34%)]" />
                <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-leaf-500/25 bg-leaf-500/10 text-leaf-fg shadow-2xl shadow-leaf-500/10"><Calculator className="h-11 w-11" /></div>
                <p className="relative mt-6 font-display text-2xl font-semibold text-white">Your recommendation will appear here</p>
                <p className="relative mt-3 max-w-md text-sm leading-6 text-mist-400">Enter 50 or more monthly units to see an automatic preview. Add optional roof area and budget for a more useful comparison.</p>
                <div className="relative mt-8 grid w-full max-w-lg grid-cols-2 gap-3 sm:grid-cols-4">{['System size', 'Generation', 'Savings', 'Coverage'].map((label) => <div key={label} className="rounded-xl border border-white/8 bg-navy-950/35 px-3 py-4 text-xs text-mist-500"><div className="mx-auto mb-2 h-2 w-10 rounded-full bg-white/8" />{label}</div>)}</div>
              </div>
            )
          )}
        </div>
      </div>
      </div>
    </section>
  );
}
