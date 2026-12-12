import test from 'node:test';
import assert from 'node:assert/strict';
import { orderWalletLine, walletSummary } from '../src/services/wallet.js';

test('wallet shows advance and total balances independently', () => {
  const order = { orderId: 'SC-2026-0001', status: 'payment_verified', totalAmount: 40_000, advanceAmount: 10_000, payment: { status: 'verified', receivedAmount: 10_000 } };
  assert.deepEqual(orderWalletLine(order), {
    orderId: 'SC-2026-0001', totalAmount: 40_000, advanceAmount: 10_000, receivedAmount: 10_000,
    advanceRemaining: 0, totalRemaining: 30_000, nextPaymentAmount: 30_000, advanceComplete: true, paidInFull: false,
  });
});

test('wallet aggregates active orders and ignores cancelled orders', () => {
  const summary = walletSummary([
    { orderId: 'SC-2026-0001', status: 'payment_verified', totalAmount: 40_000, advanceAmount: 10_000, payment: { receivedAmount: 15_000 } },
    { orderId: 'SC-2026-0002', status: 'pending', totalAmount: 20_000, advanceAmount: 5_000, payment: { receivedAmount: 1_000 } },
    { orderId: 'SC-2026-0003', status: 'cancelled', totalAmount: 99_000, advanceAmount: 20_000, payment: { receivedAmount: 0 } },
  ]);
  assert.equal(summary.totalOrderValue, 60_000);
  assert.equal(summary.totalReceived, 16_000);
  assert.equal(summary.advanceRemaining, 4_000);
  assert.equal(summary.totalRemaining, 44_000);
  assert.equal(summary.settled, false);
});
