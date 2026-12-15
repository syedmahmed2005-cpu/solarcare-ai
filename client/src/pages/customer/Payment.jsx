// Customer interface advance payment page (/customer/orders/:orderId/payment): shows the
// amount and bank details, and uploads the payment screenshot.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Banknote, Check, ClipboardPaste, Copy, FileImage, Landmark, Send, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { PAYMENT_EMAIL_ATTEMPTS } from '../../lib/paymentFlow.js';
import { formatPKR, systemName } from '../../lib/format.js';
import { Alert, ErrorState, BackLink, PaymentStatusBadge } from '../../components/ui.jsx';

const MAX_MB = 5;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Lightweight code-native bank mark: crisp at every size and adds no image download.
function MeezanBankMark() {
  return (
    <svg viewBox="0 0 44 44" className="h-10 w-10 shrink-0 rounded-xl" role="img" aria-label="Meezan Bank">
      <rect width="44" height="44" rx="12" fill="#7b1037" />
      <path d="M10 30V17.5L16 13l6 4.5L28 13l6 4.5V30h-4V19.6l-2-1.5-4 3V30h-4v-8.9l-4-3-2 1.5V30h-4Z" fill="#fff" />
      <path d="M8.5 33.5h27" stroke="#e8b64a" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="22" cy="10" r="2" fill="#e8b64a" />
    </svg>
  );
}

function SummaryRow({ label, children }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-4 py-2 text-sm">
      <dt className="text-mist-400">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-white">{children}</dd>
    </div>
  );
}

// Order payment: exact paid amount + screenshot (uploaded to Cloudinary by the API).
export default function Payment() {
  const { orderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApiData(`/customer/orders/${orderId}`);
  const [amount, setAmount] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState('');

  // Object URL for the screenshot preview, released when the file changes.
  useEffect(() => {
    if (!file) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const order = data?.order;
  const accounts = data?.paymentAccounts || [];
  const status = order?.payment?.status || 'not_submitted';
  const receivedAmount = Number(order?.payment?.receivedAmount)
    || (['verified', 'fully_paid'].includes(status) ? Number(order?.payment?.amount) || 0 : 0);
  const advanceRemaining = Math.max(0, (Number(order?.advanceAmount) || 0) - receivedAmount);
  const totalRemaining = Math.max(0, (Number(order?.totalAmount) || 0) - receivedAmount);
  const pendingReviewAmount = (order?.paymentReviews || []).filter((review) => review.status === 'pending').reduce((sum, review) => sum + (Number(review.amount) || 0), 0);
  const availableToSubmit = Math.max(0, totalRemaining - pendingReviewAmount);
  const remainingAmount = Math.min(advanceRemaining || totalRemaining, availableToSubmit);
  const check = order?.payment?.verification || {};
  const editingFailedProof = status === 'submitted' && ['no_match', 'unavailable', 'not_configured', 'ambiguous', 'amount_mismatch'].includes(check.outcome) && (check.attempts || 0) < PAYMENT_EMAIL_ATTEMPTS;
  const canPay = order?.status !== 'cancelled' && (status !== 'submitted' || editingFailedProof) && availableToSubmit > 0;

  useEffect(() => {
    if (order?.advanceAmount != null) setAmount(String(editingFailedProof ? order.payment.amount : remainingAmount));
  }, [order?._id, editingFailedProof, order?.payment?.amount, remainingAmount]);

  function chooseFile(f) {
    setErrors((er) => ({ ...er, screenshot: undefined }));
    if (!f) return setFile(null);
    if (!TYPES.includes(f.type)) return setErrors((er) => ({ ...er, screenshot: 'Choose a JPG, PNG or WebP image' }));
    if (f.size > MAX_MB * 1024 * 1024) return setErrors((er) => ({ ...er, screenshot: `The image must be smaller than ${MAX_MB} MB` }));
    setFile(f);
  }

  function onFile(e) {
    chooseFile(e.target.files?.[0]);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    chooseFile(e.dataTransfer.files?.[0]);
  }

  function onPaste(e) {
    const image = [...(e.clipboardData?.items || [])].find((item) => item.type.startsWith('image/'));
    if (!image) return;
    e.preventDefault();
    chooseFile(image.getAsFile());
  }

  async function pasteScreenshot() {
    try {
      const items = await navigator.clipboard.read();
      const item = items.find((entry) => entry.types.some((type) => type.startsWith('image/')));
      const type = item?.types.find((entry) => entry.startsWith('image/'));
      if (!item || !type) return setErrors((current) => ({ ...current, screenshot: 'Copy an image first, then try Paste screenshot' }));
      const blob = await item.getType(type);
      chooseFile(new File([blob], `payment-${Date.now()}.${type.split('/')[1] || 'png'}`, { type }));
    } catch {
      setErrors((current) => ({ ...current, screenshot: 'Press Ctrl+V inside the screenshot box, or choose an image' }));
    }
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
    if (numericAmount > availableToSubmit) clientErrors.amount = `Enter no more than ${formatPKR(availableToSubmit)}`;
    if (!file && !editingFailedProof) clientErrors.screenshot = 'Attach a screenshot of the payment';
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);

    const body = new FormData();
    body.append('amount', amount);
    if (file) body.append('screenshot', file);
    setSubmitting(true);
    try {
      const result = await api(`/customer/orders/${order.orderId}/payment`, { method: 'POST', body });
      navigate(`/customer/orders/${order.orderId}`, {
        replace: true,
        state: { paymentSubmitted: Boolean(result.autoVerified), autoVerified: result.autoVerified, verificationMessage: result.autoVerified ? result.message : '' },
      });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setMessage(err.message);
      setSubmitting(false);
    }
  }

  const paidPercent = order?.totalAmount ? Math.min(100, (receivedAmount / order.totalAmount) * 100) : 0;

  return (
    <div className="sc-payment-page pb-[max(1rem,env(safe-area-inset-bottom))]">
      <BackLink to={`/customer/orders/${orderId}`}>Order {orderId}</BackLink>
      <div className="mb-5 mt-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-leaf-fg">Order payment</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Submit payment proof</h1>
        <p className="mt-1 text-sm text-mist-400">Transfer the amount, then upload a clear screenshot for verification.</p>
      </div>

      {loading && (
        <div className="grid animate-pulse gap-4 xl:grid-cols-[0.92fr_1.08fr]">
          <div className="h-[34rem] rounded-2xl border border-white/8 bg-navy-800/60" />
          <div className="h-[25rem] rounded-2xl border border-white/8 bg-navy-800/60" />
        </div>
      )}
      {error && <ErrorState error={error} onRetry={reload} />}

      {order && location.state?.justPlaced && (
        <Alert type="success" className="mb-4">Order <strong>{order.orderId}</strong> placed. Complete the advance below to confirm it.</Alert>
      )}

      {order && !canPay && (
        <Alert type="info">
          {status === 'submitted' && 'Your payment proof is waiting for verification.'}
          {status === 'fully_paid' && 'This order has been paid in full.'}
          {order.status === 'cancelled' && 'Payments cannot be added to a cancelled order.'}{' '}
          <Link to={`/customer/orders/${order.orderId}`} className="font-semibold underline">View order</Link>
        </Alert>
      )}

      {order && canPay && (
        <div className="grid items-start gap-4 xl:grid-cols-[0.92fr_1.08fr] xl:gap-5">
          <aside className="overflow-hidden rounded-2xl border border-white/8 bg-navy-800/70 shadow-xl shadow-black/15 light:border-navy-600">
            <div className="border-b border-leaf-500/18 bg-leaf-500/8 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-mist-400">{advanceRemaining > 0 ? 'Advance remaining' : 'Total order balance'}</p>
                  <p className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">{formatPKR(remainingAmount)}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-leaf-500/12 text-leaf-fg"><Banknote className="h-5 w-5" /></div>
              </div>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-navy-950/70" aria-label={`${Math.round(paidPercent)}% of order paid`}>
                <div className="h-full rounded-full bg-leaf-500 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${paidPercent}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-mist-500">{Math.round(paidPercent)}% of the full order value received</p>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <dl className="divide-y divide-white/7">
                <SummaryRow label="Order">{order.orderId}</SummaryRow>
                <SummaryRow label={order.system?.custom ? 'System' : 'Package'}><span className="line-clamp-2">{systemName(order)}</span></SummaryRow>
                <SummaryRow label="Total price">{formatPKR(order.totalAmount)}</SummaryRow>
                <SummaryRow label="Required advance">{formatPKR(order.advanceAmount)}</SummaryRow>
                <SummaryRow label="Already received"><span className="text-leaf-fg">{formatPKR(receivedAmount)}</span></SummaryRow>
                <SummaryRow label="Total remaining">{formatPKR(totalRemaining)}</SummaryRow>
                <SummaryRow label="Payment status"><PaymentStatusBadge status={status} /></SummaryRow>
              </dl>

              <div className="border-t border-white/8 pt-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg"><Landmark className="h-4.5 w-4.5" /></div>
                  <div>
                    <h2 className="text-sm font-semibold">Bank transfer details</h2>
                    <p className="mt-0.5 text-xs leading-5 text-mist-400">Pay all or part of the amount. Every approved credit updates your wallet.</p>
                  </div>
                </div>
              </div>

              {accounts.length ? (
                <ul className="space-y-3">
                  {accounts.map((a, index) => (
                    <li key={`${a.method}-${a.account}`} className="overflow-hidden rounded-xl border border-white/9 bg-navy-950/35 light:border-navy-600">
                      <div className="flex items-center gap-3 border-b border-white/8 px-3.5 py-3">
                        <MeezanBankMark />
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-white">{a.method}</p>
                          <p className="text-xs text-mist-400">Secure bank transfer</p>
                        </div>
                        <ShieldCheck className="h-4 w-4 text-leaf-fg" />
                      </div>
                      <dl className="divide-y divide-white/7 px-3.5 text-sm">
                        <div className="py-3">
                          <dt className="text-[0.65rem] font-medium uppercase tracking-wider text-mist-500">Account title</dt>
                          <dd className="mt-1 font-semibold text-white">{a.title}</dd>
                        </div>
                        {[['Account number', a.account, `account-${index}`], ...(a.iban ? [['IBAN', a.iban, `iban-${index}`]] : [])].map(([label, value, key]) => (
                          <div key={key} className="flex items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <dt className="text-[0.65rem] font-medium uppercase tracking-wider text-mist-500">{label}</dt>
                              <dd className="mt-1 break-all font-mono text-xs font-semibold text-mist-100 sm:text-sm">{value}</dd>
                            </div>
                            <button type="button" onClick={() => copyDetail(value, key)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 text-mist-300 transition hover:border-leaf-500/50 hover:text-leaf-fg focus-visible:outline-2 focus-visible:outline-leaf-500" aria-label={`Copy ${label.toLowerCase()}`}>
                              {copied === key ? <Check className="h-4 w-4 text-leaf-fg" /> : <Copy className="h-4 w-4" />}
                            </button>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-mist-400">Our team will share the account details with you.</p>}

              <div className="flex items-start gap-2 rounded-xl border border-leaf-500/18 bg-leaf-500/7 px-3 py-2.5 text-xs leading-5 text-mist-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-leaf-fg" />
                <p>Use the account title shown above. Never share your banking password, PIN or OTP.</p>
              </div>
            </div>
          </aside>

          <form onSubmit={onSubmit} className="rounded-2xl border border-white/8 bg-navy-800/70 p-4 shadow-xl shadow-black/15 light:border-navy-600 sm:p-5" noValidate>
            <div className="flex items-start gap-3 border-b border-white/8 pb-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg"><FileImage className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg font-semibold">Submit your payment proof</h2>
                <p className="mt-0.5 text-xs leading-5 text-mist-400">Enter the exact amount sent and attach the transaction screenshot.</p>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              {editingFailedProof && <Alert type="info">The last automatic check did not find a match. You can correct the amount, replace the screenshot, or keep the screenshot and submit it again.</Alert>}
              {pendingReviewAmount > 0 && <Alert type="info">{formatPKR(pendingReviewAmount)} is waiting for admin review. You can still submit another payment, up to {formatPKR(availableToSubmit)}.</Alert>}
              {status === 'rejected' && <Alert type="error">Previous proof rejected{order.payment?.rejectReason ? `: ${order.payment.rejectReason}` : '.'}</Alert>}
              {message && <Alert type="error">{message}</Alert>}

              <div>
                <label htmlFor="field-amount" className="field-label">Amount paid</label>
                <div className={`flex min-h-11 overflow-hidden rounded-xl border bg-navy-950/60 transition focus-within:ring-2 ${errors.amount ? 'border-red-400/70 focus-within:ring-red-400/25' : 'border-white/10 focus-within:border-leaf-500 focus-within:ring-leaf-500/25'}`}>
                  <span className="flex items-center border-r border-white/8 px-3 text-sm font-semibold text-mist-400">PKR</span>
                  <input id="field-amount" name="amount" type="number" min="1" max={availableToSubmit} step="0.01" inputMode="decimal" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm font-semibold text-white outline-none" value={amount} onChange={(e) => { setAmount(e.target.value); setErrors((current) => ({ ...current, amount: undefined })); }} aria-invalid={Boolean(errors.amount)} />
                </div>
                <p className={`mt-1.5 text-xs ${errors.amount ? 'text-danger-fg' : 'text-mist-500'}`}>{errors.amount || `${advanceRemaining > 0 ? 'Advance remaining' : 'Order balance'}: ${formatPKR(remainingAmount)}`}</p>
              </div>

              <div>
                <span className="field-label">Payment screenshot</span>
                <label htmlFor="screenshot" tabIndex={0} onPaste={onPaste} onDragEnter={(e) => { e.preventDefault(); setDragging(true); }} onDragOver={(e) => e.preventDefault()} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`sc-upload-zone flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-4 text-center transition duration-150 motion-reduce:transition-none ${errors.screenshot ? 'border-red-400/70' : dragging ? 'border-leaf-500 bg-leaf-500/8' : 'border-white/18 bg-navy-950/25 hover:border-leaf-500/60 hover:bg-leaf-500/4'}`}>
                  {(preview || (editingFailedProof && order.payment?.proofUrl)) ? (
                    <img src={preview || order.payment.proofUrl} alt="Payment screenshot preview" className="max-h-40 max-w-full rounded-lg object-contain" />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-leaf-500/10 text-leaf-fg"><UploadCloud className="h-6 w-6" /></div>
                  )}
                  <span className="mt-3 text-sm font-semibold text-white">{file ? 'Replace screenshot' : 'Choose an image or drag and drop'}</span>
                  <span className="mt-1 text-xs text-mist-500">Choose, drag and drop, or press Ctrl+V · JPG, PNG or WebP · Up to {MAX_MB} MB</span>
                </label>
                <input id="screenshot" name="screenshot" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onClick={(e) => { e.currentTarget.value = ''; }} onChange={onFile} />
                <button type="button" onClick={pasteScreenshot} className="btn-ghost mt-2 w-full"><ClipboardPaste className="h-4 w-4" /> Paste screenshot</button>
                {file && (
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-navy-950/30 px-3 py-2 text-xs">
                    <span className="min-w-0 truncate text-mist-300">{file.name} · {(file.size / 1024).toFixed(0)} KB</span>
                    <button type="button" onClick={() => setFile(null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-mist-400 hover:bg-white/5 hover:text-danger-fg" aria-label="Remove screenshot"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
                {errors.screenshot && <p className="mt-1.5 text-xs text-danger-fg">{errors.screenshot}</p>}
              </div>

              <button type="submit" className="btn-primary min-h-11 w-full" disabled={submitting}>
                <Send className="h-4 w-4" /> {submitting ? 'Checking payment…' : 'Submit payment proof'}
              </button>
              <p className="text-center text-[0.7rem] leading-5 text-mist-500">Your proof is checked against recent Meezan credit alerts. We never ask for your PIN or OTP.</p>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
