export const PAYMENT_EMAIL_ATTEMPTS = 2;
export const PAYMENT_RETRY_COOLDOWN_MS = 15_000;
export const PAYMENT_RETRY_COOLDOWN_SECONDS = PAYMENT_RETRY_COOLDOWN_MS / 1000;
export const RETRYABLE_EMAIL_OUTCOMES = ['no_match', 'unavailable', 'not_configured', 'ambiguous', 'amount_mismatch'];

export function canRetryPaymentVerification(check = {}) {
  return RETRYABLE_EMAIL_OUTCOMES.includes(check.outcome) && (check.attempts || 0) < PAYMENT_EMAIL_ATTEMPTS;
}

export function paymentProgress(order, newlyApproved = 0) {
  const required = Math.max(0, Number(order.advanceAmount) || 0);
  const alreadyReceived = Math.max(0, Number(order.payment?.receivedAmount) || 0);
  const received = Math.round((alreadyReceived + Math.max(0, Number(newlyApproved) || 0)) * 100) / 100;
  const remaining = Math.max(0, Math.round((required - received) * 100) / 100);
  const totalRequired = Math.max(required, Number(order.totalAmount) || 0);
  const totalRemaining = Math.max(0, Math.round((totalRequired - received) * 100) / 100);
  return {
    required,
    received,
    remaining,
    complete: remaining === 0,
    advanceJustCompleted: alreadyReceived < required && remaining === 0,
    totalRequired,
    totalRemaining,
    paidInFull: totalRemaining === 0,
  };
}

// Orders whose payment waits for the admin: the sidebar badge, daily summary and staff assistant share this rule.
export const PAYMENT_ADMIN_FILTER = {
  $or: [
    { paymentReviews: { $elemMatch: { status: 'pending' } } },
    {
      'payment.status': 'submitted',
      $or: [{ 'payment.verification.attempts': { $gte: PAYMENT_EMAIL_ATTEMPTS } }, { 'payment.verification.outcome': { $exists: false } }],
    },
  ],
};
