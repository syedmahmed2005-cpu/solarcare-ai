import Order from '../models/Order.js';
import Quote from '../models/Quote.js';

export function quoteStatusForOrder(order = {}) {
  const requiredAdvance = Math.max(0, Number(order.advanceAmount) || 0);
  const received = Math.max(0, Number(order.payment?.receivedAmount) || 0);
  const alreadyProceeded = ['payment_verified', 'scheduled', 'in_progress', 'completed'].includes(order.status)
    || ['verified', 'fully_paid'].includes(order.payment?.status);
  return alreadyProceeded || (requiredAdvance > 0 && received >= requiredAdvance) ? 'ordered' : 'payment_pending';
}

// Corrects records created under the old policy, where linking a pending order marked
// its quote as ordered before any advance was approved. Safe to run on every startup.
export async function reconcileQuotePaymentStatuses() {
  const linkedOrders = await Order.find(
    { quote: { $exists: true, $ne: null } },
    'quote status advanceAmount payment.status payment.receivedAmount',
  ).lean();
  const ordered = [];
  const paymentPending = [];
  for (const order of linkedOrders) {
    (quoteStatusForOrder(order) === 'ordered' ? ordered : paymentPending).push(order.quote);
  }

  const [orderedResult, pendingResult] = await Promise.all([
    ordered.length ? Quote.updateMany({ _id: { $in: ordered }, status: { $ne: 'ordered' } }, { $set: { status: 'ordered' } }) : null,
    paymentPending.length ? Quote.updateMany({ _id: { $in: paymentPending }, status: { $ne: 'payment_pending' } }, { $set: { status: 'payment_pending' } }) : null,
  ]);
  return {
    ordered: orderedResult?.modifiedCount || 0,
    paymentPending: pendingResult?.modifiedCount || 0,
  };
}
