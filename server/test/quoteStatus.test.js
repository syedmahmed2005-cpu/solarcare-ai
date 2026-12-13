import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteStatusForOrder } from '../src/services/quoteStatus.js';

test('a linked quote stays awaiting advance until approved payments cover the full advance', () => {
  assert.equal(quoteStatusForOrder({ advanceAmount: 25_000, payment: { receivedAmount: 0 } }), 'payment_pending');
  assert.equal(quoteStatusForOrder({ advanceAmount: 25_000, payment: { receivedAmount: 24_999 } }), 'payment_pending');
  assert.equal(quoteStatusForOrder({ advanceAmount: 25_000, payment: { receivedAmount: 25_000 } }), 'ordered');
  assert.equal(quoteStatusForOrder({ advanceAmount: 25_000, payment: { receivedAmount: 30_000 } }), 'ordered');
  assert.equal(quoteStatusForOrder({ status: 'completed', payment: {} }), 'ordered');
});
