import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAYMENT_EMAIL_ATTEMPTS,
  PAYMENT_RETRY_COOLDOWN_MS,
  PAYMENT_RETRY_COOLDOWN_SECONDS,
  canRetryPaymentVerification,
  paymentProgress,
} from '../src/services/paymentFlow.js';

test('payment verification allows exactly two checks with a 15-second cooldown', () => {
  assert.equal(PAYMENT_EMAIL_ATTEMPTS, 2);
  assert.equal(PAYMENT_RETRY_COOLDOWN_MS, 15_000);
  assert.equal(PAYMENT_RETRY_COOLDOWN_SECONDS, 15);
  assert.equal(canRetryPaymentVerification({ outcome: 'no_match', attempts: 1 }), true);
  assert.equal(canRetryPaymentVerification({ outcome: 'not_configured', attempts: 2 }), false);
  assert.equal(canRetryPaymentVerification({ outcome: 'ambiguous', attempts: 3 }), false);
  assert.equal(canRetryPaymentVerification({ outcome: 'matched', attempts: 1 }), false);
});

test('a verified partial payment is accumulated and leaves the correct remaining balance', () => {
  assert.deepEqual(
    paymentProgress({ advanceAmount: 10_000, payment: { receivedAmount: 0 } }, 1_000),
    { required: 10_000, received: 1_000, remaining: 9_000, complete: false, advanceJustCompleted: false, totalRequired: 10_000, totalRemaining: 9_000, paidInFull: false },
  );
  assert.deepEqual(
    paymentProgress({ advanceAmount: 10_000, payment: { receivedAmount: 1_000 } }, 9_000),
    { required: 10_000, received: 10_000, remaining: 0, complete: true, advanceJustCompleted: true, totalRequired: 10_000, totalRemaining: 0, paidInFull: true },
  );
});

test('overpayment never creates a negative remaining balance', () => {
  assert.deepEqual(
    paymentProgress({ advanceAmount: 10_000, payment: { receivedAmount: 9_000 } }, 1_500),
    { required: 10_000, received: 10_500, remaining: 0, complete: true, advanceJustCompleted: true, totalRequired: 10_000, totalRemaining: 0, paidInFull: true },
  );
});

test('payments continue to reduce the full order balance after the advance is complete', () => {
  assert.deepEqual(
    paymentProgress({ totalAmount: 40_000, advanceAmount: 10_000, payment: { receivedAmount: 10_000 } }, 5_000),
    { required: 10_000, received: 15_000, remaining: 0, complete: true, advanceJustCompleted: false, totalRequired: 40_000, totalRemaining: 25_000, paidInFull: false },
  );
});
