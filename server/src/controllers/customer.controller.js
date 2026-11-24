// Customer area: saved quotes, orders and advance payment.
import mongoose from 'mongoose';
import Quote from '../models/Quote.js';
import Order from '../models/Order.js';
import Package from '../models/Package.js';
import { ApiError } from '../utils/ApiError.js';
import { pkDateFromString } from '../utils/dates.js';
import { estimate } from '../services/estimator.js';
import { getSettings } from '../services/settings.js';
import { uploadBuffer } from '../config/cloudinary.js';
import { notifyOrderPlaced, notifyPaymentProofReceived } from '../services/notify.js';

const PACKAGE_FIELDS = 'name capacityKw systemType price panels inverter battery warrantyYears specs';

// Fire-and-forget: notifications must never delay or fail the request.
const background = (promise, label) => promise.catch((err) => console.error(`[notify] ${label}:`, err.message));

// ---------- Overview ----------

// GET /api/customer
export async function overview(req, res) {
  const [orders, quotes] = await Promise.all([
    Order.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('package', 'name capacityKw').lean(),
    Quote.countDocuments({ customer: req.user._id, status: 'saved' }),
  ]);
  res.json({
    success: true,
    area: 'customer',
    user: { id: req.user._id, name: req.user.name, role: req.user.role },
    stats: {
      orders: orders.length,
      awaitingPayment: orders.filter((o) => o.status === 'pending' && ['not_submitted', 'rejected'].includes(o.payment?.status)).length,
      savedQuotes: quotes,
    },
    latestOrder: orders[0] || null,
  });
}

// ---------- Quotes ----------

// POST /api/customer/quotes  — re-runs the estimator on the server and saves the result
export async function saveQuote(req, res) {
  const result = await estimate(req.body);
  const quote = await Quote.create({
    customer: req.user._id,
    inputs: req.body,
    result: { ...result, package: result.package._id },
    status: 'saved',
  });
  await quote.populate('result.package', PACKAGE_FIELDS);
  res.status(201).json({ success: true, quote });
}

// GET /api/customer/quotes
export async function listQuotes(req, res) {
  const quotes = await Quote.find({ customer: req.user._id })
    .sort({ createdAt: -1 })
    .populate('result.package', PACKAGE_FIELDS)
    .populate('order', 'orderId status')
    .lean();
  res.json({ success: true, quotes });
}

// GET /api/customer/quotes/:id
export async function getQuote(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Quote not found');
  const quote = await Quote.findOne({ _id: req.params.id, customer: req.user._id })
    .populate('result.package', PACKAGE_FIELDS)
    .populate('order', 'orderId status')
    .lean();
  if (!quote) throw ApiError.notFound('Quote not found');
  res.json({ success: true, quote });
}

// ---------- Orders ----------

async function findOwnOrder(req) {
  const orderId = String(req.params.orderId || '').toUpperCase();
  if (!/^SC-\d{4}-\d{4,}$/.test(orderId)) throw ApiError.notFound('Order not found');
  const order = await Order.findOne({ orderId, customer: req.user._id })
    .populate('package', PACKAGE_FIELDS)
    .populate('installation.technician', 'name phone');
  if (!order) throw ApiError.notFound('Order not found');
  return order;
}

// POST /api/customer/orders
export async function createOrder(req, res) {
  const { quoteId, packageId, address, preferredDate, customerNotes } = req.body;

  let quote = null;
  let pkg;
  if (quoteId) {
    quote = await Quote.findOne({ _id: quoteId, customer: req.user._id });
    if (!quote) throw ApiError.notFound('Quote not found');
    if (quote.status === 'ordered') throw ApiError.conflict('An order has already been placed for this quote');
    pkg = await Package.findOne({ _id: quote.result.package, active: true });
  } else {
    pkg = await Package.findOne({ _id: packageId, active: true });
  }
  if (!pkg) throw ApiError.badRequest('This package is no longer available. Please choose another one.');

  const { advancePaymentPercent } = await getSettings(['advancePaymentPercent']);
  const order = await Order.create({
    customer: req.user._id,
    package: pkg._id,
    quote: quote?._id,
    address,
    preferredDate: pkDateFromString(preferredDate),
    customerNotes,
    totalAmount: pkg.price,
    advancePercent: advancePaymentPercent,
    statusHistory: [{ status: 'pending', note: 'Order placed', by: req.user._id }],
  });

  if (quote) {
    quote.status = 'ordered';
    quote.order = order._id;
    await quote.save();
  }

  background(notifyOrderPlaced({ order, customer: req.user, pkg }), 'order_placed');
  await order.populate('package', PACKAGE_FIELDS);
  res.status(201).json({ success: true, order });
}

// GET /api/customer/orders
export async function listOrders(req, res) {
  const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('package', PACKAGE_FIELDS).lean();
  res.json({ success: true, orders });
}

// GET /api/customer/orders/:orderId
export async function getOrder(req, res) {
  const order = await findOwnOrder(req);
  const { paymentAccounts } = await getSettings(['paymentAccounts']);
  res.json({ success: true, order, paymentAccounts });
}

// POST /api/customer/orders/:orderId/payment  (multipart: reference + screenshot)
export async function submitPayment(req, res) {
  const order = await findOwnOrder(req);

  if (order.status !== 'pending') throw ApiError.conflict('The payment for this order has already been verified');
  if (order.payment?.status === 'submitted') {
    throw ApiError.conflict('Your payment proof is already waiting for verification');
  }
  if (!req.file) {
    throw ApiError.badRequest('Please attach a screenshot of the payment', [{ field: 'screenshot', message: 'Attach a screenshot of the payment' }]);
  }

  // The same bank/wallet reference cannot be used for two orders.
  const reference = req.body.reference;
  const duplicate = await Order.exists({ _id: { $ne: order._id }, 'payment.reference': reference, 'payment.status': { $ne: 'rejected' } });
  if (duplicate) {
    throw ApiError.conflict('This transaction reference has already been used for another order', [
      { field: 'reference', message: 'This reference has already been used' },
    ]);
  }

  const upload = await uploadBuffer(req.file.buffer, {
    folder: 'solarcare/payment-proofs',
    public_id: `${order.orderId}-${Date.now()}`,
  });

  order.set({
    'payment.reference': reference,
    'payment.proofUrl': upload.secure_url,
    'payment.status': 'submitted',
    'payment.submittedAt': new Date(),
    'payment.rejectReason': undefined,
  });
  order.paymentHistory.push({ action: 'submitted', reference, proofUrl: upload.secure_url, by: req.user._id });
  await order.save();

  background(notifyPaymentProofReceived({ order, customer: req.user, pkg: order.package }), 'payment_proof_received');
  res.json({ success: true, order });
}
