// Customer interface advance payment page (/customer/orders/:orderId/payment): shows the
// amount and bank details, and uploads the transaction reference + screenshot.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Check, Copy, ImageIcon, Send, ShieldCheck, Upload } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatPKR, systemName } from '../../lib/format.js';
import FormField from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, InfoRow, BackLink, PaymentStatusBadge } from '../../components/ui.jsx';

const MAX_MB = 5;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Lightweight code-native bank mark: crisp at every size and adds no image download.
function MeezanBankMark() {
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0 rounded-xl shadow-lg shadow-[#7b1037]/20" role="img" aria-label="Meezan Bank">
      <rect width="44" height="44" rx="12" fill="#7b1037" />
      <path d="M10 30V17.5L16 13l6 4.5L28 13l6 4.5V30h-4V19.6l-2-1.5-4 3V30h-4v-8.9l-4-3-2 1.5V30h-4Z" fill="#fff" />
      <path d="M8.5 33.5h27" stroke="#e8b64a" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="22" cy="10" r="2" fill="#e8b64a" />
    </svg>
  );
}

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
  const [copied, setCopied] = useState('');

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
  const canPay = order?.status === 'pending' && ['not_submitted', 'partially_paid', 'rejected'].includes(status);
  const receivedAmount = Number(order?.payment?.receivedAmount) || 0;
  const remainingAmount = Math.max(0, (Number(order?.advanceAmount) || 0) - receivedAmount);

  useEffect(() => {
    if (order?.advanceAmount != null) setAmount(String(remainingAmount));
  }, [order?._id, remainingAmount]);

  function onFile(e) {
    const f = e.target.files?.[0];
    setErrors((er) => ({ ...er, screenshot: undefined }));
    if (!f) return setFile(null);
    if (!TYPES.includes(f.type)) return setErrors((er) => ({ ...er, screenshot: 'Choose a JPG, PNG or WebP image' }));
    if (f.size > MAX_MB * 1024 * 1024) return setErrors((er) => ({ ...er, screenshot: `The image must be smaller than ${MAX_MB} MB` }));
    setFile(f);
  }

  async function copyDetail(value, key) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('');
    }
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
              <p className="text-sm text-mist-400">Remaining to proceed</p>
              <p className="font-display text-4xl font-bold text-gradient-solar">{formatPKR(remainingAmount)}</p>
            </div>
            <dl className="divide-y divide-white/8">
              <InfoRow label="Order">{order.orderId}</InfoRow>
              <InfoRow label={order.system?.custom ? 'System' : 'Package'}>{systemName(order)}</InfoRow>
              <InfoRow label="Total price">{formatPKR(order.totalAmount)}</InfoRow>
              <InfoRow label="Required advance">{formatPKR(order.advanceAmount)}</InfoRow>
              <InfoRow label="Already received">{formatPKR(receivedAmount)}</InfoRow>
              <InfoRow label="Payment status"><PaymentStatusBadge status={status} /></InfoRow>
            </dl>
            <div className="space-y-3">
              <div>
                <p className="label-caps text-[0.65rem]">Bank transfer details</p>
                <p className="mt-1 text-sm text-mist-400">You may pay all or part of the remaining amount. Each approved credit is added to your order balance.</p>
              </div>
              {accounts.length ? (
                <ul className="space-y-3">
                  {accounts.map((a, index) => (
                    <li key={`${a.method}-${a.account}`} className="overflow-hidden rounded-2xl border border-[#8a1745]/35 bg-linear-to-br from-[#7b1037]/12 via-navy-950/55 to-leaf-500/8 shadow-lg shadow-black/10">
                      <div className="flex items-center gap-3 border-b border-white/8 px-4 py-3">
                        <MeezanBankMark />
                        <div className="min-w-0">
                          <p className="font-display text-base font-semibold text-white">{a.method}</p>
                          <p className="text-xs text-mist-400">Secure bank transfer</p>
                        </div>
                      </div>
                      <dl className="space-y-3 p-4 text-sm">
                        <div>
                          <dt className="text-xs font-medium uppercase tracking-wider text-mist-500">Account title</dt>
                          <dd className="mt-1 font-semibold text-white">{a.title}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-navy-900/45 px-3 py-2.5">
                          <div className="min-w-0">
                            <dt className="text-[0.65rem] font-medium uppercase tracking-wider text-mist-500">Account number</dt>
                            <dd className="mt-0.5 break-all font-mono font-semibold text-mist-100">{a.account}</dd>
                          </div>
                          <button type="button" onClick={() => copyDetail(a.account, `account-${index}`)} className="btn-ghost h-9 shrink-0 px-3" aria-label="Copy account number">
                            {copied === `account-${index}` ? <Check className="h-4 w-4 text-leaf-fg" /> : <Copy className="h-4 w-4" />}
                          </button>
                        </div>
                        {a.iban && (
                          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-navy-900/45 px-3 py-2.5">
                            <div className="min-w-0">
                              <dt className="text-[0.65rem] font-medium uppercase tracking-wider text-mist-500">IBAN</dt>
                              <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-mist-100 sm:text-sm">{a.iban}</dd>
                            </div>
                            <button type="button" onClick={() => copyDetail(a.iban, `iban-${index}`)} className="btn-ghost h-9 shrink-0 px-3" aria-label="Copy IBAN">
                              {copied === `iban-${index}` ? <Check className="h-4 w-4 text-leaf-fg" /> : <Copy className="h-4 w-4" />}
                            </button>
                          </div>
                        )}
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-mist-400">Our team will share the account details with you.</p>
              )}
              <div className="flex items-start gap-2 rounded-xl border border-leaf-500/20 bg-leaf-500/8 px-3 py-2.5 text-xs text-mist-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-leaf-fg" />
                <p>Use the account title shown above. Never share your banking password, PIN or OTP with SolarCare.</p>
              </div>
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
              hint={`Enter the exact amount sent. Remaining to proceed: ${formatPKR(remainingAmount)}.`}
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
              <Send className="h-4 w-4" /> {submitting ? 'Checking payment…' : 'Submit payment proof'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
