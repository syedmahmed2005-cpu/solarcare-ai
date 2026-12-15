// Customer interface new order form (/customer/orders/new?quote= or ?package=):
// installation address, preferred date and notes, with the price and advance summary.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ShoppingCart } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { chosenOption, formatPKR, pkDateString } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import FormField from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, InfoRow, BackLink, PreliminaryLabel } from '../../components/ui.jsx';

// Place an order from a saved quote (?quote=id) or a package (?package=id).
export default function NewOrder() {
  const [params] = useSearchParams();
  const quoteId = params.get('quote');
  const packageId = params.get('package');
  const { user } = useAuth();
  const navigate = useNavigate();

  const quote = useApiData(quoteId ? `/customer/quotes/${quoteId}` : null);
  const pkgData = useApiData(!quoteId && packageId ? `/packages/${packageId}` : null);
  const settings = useApiData('/settings/public');

  const [form, setForm] = useState({
    line1: user?.address?.line1 || '',
    area: user?.address?.area || '',
    city: user?.address?.city || 'Lahore',
    preferredDate: '',
    customerNotes: '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!quoteId && !packageId) {
    return (
      <div>
        <PageHeader label="New order" title="Choose what to order" />
        <Alert type="info">
          Start from a <Link to="/customer/quote" className="font-semibold underline">saved quote</Link> or pick one of our{' '}
          <Link to="/packages" className="font-semibold underline">packages</Link>.
        </Alert>
      </div>
    );
  }

  const loading = quote.loading || pkgData.loading || settings.loading;
  const loadError = quote.error || pkgData.error || settings.error;
  // From a quote: the card the customer chose (panel kW + inverter); otherwise a fixed package.
  // Quotes saved before component-based sizing carry a package in their card.
  const choice = quoteId ? chosenOption(quote.data?.quote) : null;
  const designed = Boolean(choice?.inverterLabel);
  const pkg = quoteId ? (designed ? null : choice?.package) : pkgData.data?.package;
  const alreadyOrdered = quote.data?.quote?.status === 'ordered';
  const awaitingAdvance = quoteId && !alreadyOrdered && Boolean(quote.data?.quote?.order);
  const total = quoteId ? choice?.price : pkg?.price;
  const advancePercent = settings.data?.settings?.advancePaymentPercent ?? 25;
  const advanceAmount = Math.round(((total || 0) * advancePercent) / 100);

  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: undefined, [`address.${e.target.name}`]: undefined }));
  };

  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    const clientErrors = {};
    if (form.line1.trim().length < 5) clientErrors.line1 = 'Enter the full house / street address';
    if (form.area.trim().length < 2) clientErrors.area = 'Enter the area or society';
    if (!form.preferredDate) clientErrors.preferredDate = 'Choose a preferred installation date';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    setSubmitting(true);
    try {
      const body = {
        ...(quoteId ? { quoteId } : { packageId }),
        address: { line1: form.line1, area: form.area, city: form.city },
        preferredDate: form.preferredDate,
        ...(form.customerNotes.trim() ? { customerNotes: form.customerNotes } : {}),
      };
      const data = await api('/customer/orders', { method: 'POST', body });
      navigate(`/customer/orders/${data.order.orderId}/payment`, { state: { justPlaced: true } });
    } catch (err) {
      // Map "address.line1" style server fields onto the form inputs.
      const fe = err.fieldErrors || {};
      setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k.replace(/^address\./, ''), v])));
      setMessage(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div>
      <BackLink to={quoteId ? '/customer/quote' : '/packages'}>{quoteId ? 'Back to quotes' : 'Back to packages'}</BackLink>
      <PageHeader label="New order" title="Place your order" subtitle="Tell us where to install and which date suits you. Once your advance is verified, we automatically assign the best available technician." />

      {loading && <LoadingState />}
      {loadError && <ErrorState error={loadError} />}
      {alreadyOrdered && (
        <Alert type="info">
          This quote has already been ordered.{' '}
          <Link className="font-semibold underline" to={`/customer/orders/${quote.data.quote.order?.orderId}`}>View the order</Link>
        </Alert>
      )}
      {awaitingAdvance && (
        <Alert type="info">
          This quote already has an advance payment in progress.{' '}
          <Link className="font-semibold underline" to={`/customer/orders/${quote.data.quote.order.orderId}/payment`}>Continue payment</Link>
        </Alert>
      )}

      {(designed || pkg) && !alreadyOrdered && !awaitingAdvance && (
        <div className="sc-new-order-layout grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
          <form onSubmit={onSubmit} className="sc-new-order-form card space-y-5" noValidate>
            {message && <Alert type="error">{message}</Alert>}
            <h2 className="text-lg font-semibold">Installation details</h2>
            <FormField label="House / street address" name="line1" placeholder="e.g. House 45, Street 3, Block R" value={form.line1} onChange={onChange} error={errors.line1} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Area / society" name="area" placeholder="e.g. Johar Town" value={form.area} onChange={onChange} error={errors.area} />
              <FormField label="City" name="city" value={form.city} onChange={onChange} error={errors.city} />
            </div>
            <FormField
              label="Preferred installation date"
              name="preferredDate"
              type="date"
              min={pkDateString(1)}
              max={pkDateString(120)}
              hint="We prioritise this date and automatically assign an available technician after your advance is verified."
              value={form.preferredDate}
              onChange={onChange}
              error={errors.preferredDate}
            />
            <div>
              <label htmlFor="field-customerNotes" className="field-label">Notes for our team (optional)</label>
              <textarea
                id="field-customerNotes"
                name="customerNotes"
                rows={3}
                maxLength={500}
                className="input"
                placeholder="e.g. Roof access is from the stairs at the back"
                value={form.customerNotes}
                onChange={onChange}
              />
            </div>
            <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
              <ShoppingCart className="h-4 w-4" /> {submitting ? 'Placing order…' : 'Place order'}
            </button>
          </form>

          <aside className="sc-new-order-summary card">
            <p className="label-caps">Order summary</p>
            <h2 className="mt-2 text-xl font-semibold">{designed ? choice.name : pkg.name}</h2>
            <p className="text-sm text-mist-400">
              {designed
                ? `${choice.panelCount} × ${choice.panelWatts || 585} W panels · ${choice.inverterLabel}`
                : `${pkg.capacityKw} kW · ${pkg.panels?.count} × ${pkg.panels?.wattage} W panels`}
            </p>
            <dl className="mt-5 divide-y divide-white/8">
              <InfoRow label={designed ? 'Estimated price' : 'Package price'}>{formatPKR(total)}</InfoRow>
              <InfoRow label={`Advance to confirm (${advancePercent}%)`}>
                <span className="text-gradient-solar font-display text-lg font-bold">{formatPKR(advanceAmount)}</span>
              </InfoRow>
              <InfoRow label="Balance after installation">{formatPKR((total || 0) - advanceAmount)}</InfoRow>
            </dl>
            <PreliminaryLabel className="mt-5" />
          </aside>
        </div>
      )}
    </div>
  );
}
