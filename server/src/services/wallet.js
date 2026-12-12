const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

// Older orders may have a verified amount but no cumulative receivedAmount yet.
export function receivedForOrder(order) {
  const cumulative = Math.max(0, roundMoney(order.payment?.receivedAmount));
  if (cumulative > 0) return cumulative;
  if (['verified', 'fully_paid'].includes(order.payment?.status)) {
    return Math.max(0, roundMoney(order.payment?.amount ?? order.advanceAmount));
  }
  return 0;
}

export function orderWalletLine(order) {
  const totalAmount = Math.max(0, roundMoney(order.totalAmount));
  const advanceAmount = Math.max(0, roundMoney(order.advanceAmount));
  const receivedAmount = receivedForOrder(order);
  const advanceRemaining = Math.max(0, roundMoney(advanceAmount - receivedAmount));
  const totalRemaining = Math.max(0, roundMoney(totalAmount - receivedAmount));
  const pendingReviewAmount = roundMoney((order.paymentReviews || [])
    .filter((review) => review.status === 'pending')
    .reduce((total, review) => total + (Number(review.amount) || 0), 0));
  const availableToSubmit = Math.max(0, roundMoney(totalRemaining - pendingReviewAmount));
  return {
    orderId: order.orderId,
    totalAmount,
    advanceAmount,
    receivedAmount,
    advanceRemaining,
    totalRemaining,
    pendingReviewAmount,
    availableToSubmit,
    nextPaymentAmount: advanceRemaining || totalRemaining,
    advanceComplete: advanceRemaining === 0,
    paidInFull: totalRemaining === 0,
  };
}

export function walletSummary(orders = []) {
  const active = orders.filter((order) => order.status !== 'cancelled');
  const lines = active.map((order) => ({ ...orderWalletLine(order), order }));
  const sum = (key) => roundMoney(lines.reduce((total, line) => total + line[key], 0));
  return {
    totalOrderValue: sum('totalAmount'),
    totalReceived: sum('receivedAmount'),
    advanceRemaining: sum('advanceRemaining'),
    totalRemaining: sum('totalRemaining'),
    settled: lines.every((line) => line.paidInFull),
    lines,
  };
}
