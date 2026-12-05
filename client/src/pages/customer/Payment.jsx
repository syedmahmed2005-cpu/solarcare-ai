// Customer interface advance payment page (/customer/orders/:orderId/payment): shows the
// amount and bank details, and uploads the transaction reference + screenshot.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Upload, ImageIcon, Send } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatPKR, systemName } from '../../lib/format.js';
import FormField from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, InfoRow, BackLink, PaymentStatusBadge } from '../../components/ui.jsx';

const MAX_MB = 5;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Advance payment: transaction reference + screenshot (uploaded to Cloudinary by the API).
export default function Payment() {
  const { orderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApiData(`/customer/orders/${orderId}`);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Object URL for the screenshot preview, released when the file changes.
  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const order = data?.order;
  const accounts = data?.paymentAccounts || [];
  const status = order?.payment?.status || 'not_submitted';
  const canPay = order?.status === 'pending' && ['not_submitted', 'rejected'].includes(status);

  useEffect(() => {
    if (order?.advanceAmount != null) setAmount(String(order.advanceAmount));
  }, [order?._id, order?.advanceAmount]);

  function onFile(e) {
    const f = e.target.files?.[0];
    setErrors((er) => ({ ...er, screenshot: undefined }));
    if (!f) return setFile(null);
    if (!TYPES.includes(f.type)) return setErrors((er) => ({ ...er, screenshot: 'Choose a JPG, PNG or WebP image' }));
    if (f.size > MAX_MB * 1024 * 1024) return setErrors((er) => ({ ...er, screenshot: `The image must be smaller than ${MAX_MB} MB` }));
    setFile(f);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setMessage('');
    const clientErrors = {};
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) clientErrors.amount = 'Enter the amount you paid';
    if (reference.trim().length < 4) clientErrors.reference = 'Enter the transaction reference (at least 4 characters)';
    if (!file) clientErrors.screenshot = 'Attach a screenshot of the payment';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    const body = new FormData();
    body.append('amount', amount);
    body.append('reference', reference.trim());
    body.append('screenshot', file);
    setSubmitting(true);
    try {
      const result = await api(`/customer/orders/${order.orderId}/payment`, { method: 'POST', body });
      navigate(`/customer/orders/${order.orderId}`, {
        replace: true,
        state: { paymentSubmitted: true, autoVerified: result.autoVerified, verificationMessage: result.message },
      });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div>
      <BackLink to={`/customer/orders/${orderId}`}>Order {orderId}</BackLink>
      <PageHeader label="Advance payment" title={`Pay the advance for ${orderId}`} />

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}

      {order && location.state?.justPlaced && (
        <Alert type="success" className="mb-6">
          Order <strong>{order.orderId}</strong> placed! We sent the details to your email. Pay the advance below to confirm it.
        </Alert>
      )}

      {order && !canPay && (
        <Alert type="info">
          {status === 'submitted' && 'Your payment proof has been received and is waiting for verification.'}
          {status === 'verified' && 'Your advance payment has already been verified.'}
          {order.status !== 'pending' && status !== 'verified' && 'This order no longer needs an advance payment.'}{' '}
          <Link to={`/customer/orders/${order.orderId}`} className="font-semibold underline">View order</Link>
        </Alert>
      )}

      {order && canPay && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.2fr]">
          <aside className="card space-y-5">
            <div>
              <p className="text-sm text-mist-400">Advance to pay ({order.advancePercent}%)</p>
              <p className="font-display text-4xl font-bold text-gradient-solar">{formatPKR(order.advanceAmount)}</p>
            </div>
            <dl className="divide-y divide-white/8">
              <InfoRow label="Order">{order.orderId}</InfoRow>
              <InfoRow label={order.system?.custom ? 'System' : 'Package'}>{systemName(order)}</InfoRow>
              <InfoRow label="Total price">{formatPKR(order.totalAmount)}</InfoRow>
              <InfoRow label="Payment status"><PaymentStatusBadge status={status} /></InfoRow>
            </dl>
            <div>
              <p className="label-caps mb-3 text-[0.65rem]">Send the advance to</p>
              {accounts.length ? (
                <ul className="space-y-2">
                  {accounts.map((a) => (
                    <li key={`${a.method}-${a.account}`} className="rounded-xl border border-white/8 bg-navy-950/40 p-3 text-sm">
                      <p className="font-semibold text-white">{a.method}</p>
                      <p className="text-mist-300">{a.title}</p>
                      <p className="font-mono text-mist-300">{a.account}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-mist-400">Our team will share the account details with you.</p>
              )}
            </div>
          </aside>

          <form onSubmit={onSubmit} className="card space-y-5" noValidate>
            {status === 'rejected' && (
              <Alert type="error">Your previous proof was rejected{order.payment?.rejectReason ? `: ${order.payment.rejectReason}` : '.'}</Alert>
            )}
            {message && <Alert type="error">{message}</Alert>}
            <h2 className="text-lg font-semibold">Submit your payment proof</h2>
            <FormField
              label="Amount paid (PKR)"
              name="amount"
              type="number"
              min="1"
              step="0.01"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setErrors((er) => ({ ...er, amount: undefined }));
              }}
              hint={`Enter the exact amount sent. Advance due: ${formatPKR(order.advanceAmount)}.`}
              error={errors.amount}
            />
            <FormField
              label="Transaction reference / ID"
              name="reference"
              placeholder="e.g. FT2611250012345"
              hint="Shown on your bank or wallet receipt."
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setErrors((er) => ({ ...er, reference: undefined }));
              }}
              error={errors.reference}
            />

            <div>
              <span className="field-label">Payment screenshot</span>
              <label
                htmlFor="screenshot"
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
                  errors.screenshot ? 'border-red-400/60' : 'border-white/15 hover:border-leaf-500/60'
                }`}
              >
                {preview ? (
                  <img src={preview} alt="Payment screenshot preview" className="max-h-56 rounded-lg object-contain" />
                ) : (
                  <ImageIcon className="h-8 w-8 text-mist-500" />
                )}
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-leaf-fg">
                  <Upload className="h-4 w-4" /> {file ? 'Change image' : 'Choose an image'}
                </span>
                <span className="text-xs text-mist-500">{file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : `JPG, PNG or WebP, up to ${MAX_MB} MB`}</span>
              </label>
              <input id="screenshot" name="screenshot" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} />
              {errors.screenshot && <p className="mt-1.5 text-xs text-danger-fg">{errors.screenshot}</p>}
            </div>

            <button type="submit" className="btn-primary w-full py-3" disabled={submitting}>
              <Send className="h-4 w-4" /> {submitting ? 'Checking payment (up to 3 attempts)…' : 'Submit payment proof'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
