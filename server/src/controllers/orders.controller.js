// Orders module controller. Customer interface: place orders, view them, submit the advance
// payment proof, receipts (payment RC- and installation IR-) and the service history. Admin interface: list/view orders, approve or reject payments, and schedule
// installations with the scheduling engine (services/scheduling.js).
import Order, { ORDER_STATUSES, PAYMENT_STATUSES } from '../models/Order.js';
import Quote from '../models/Quote.js';
import Package from '../models/Package.js';
import Setting from '../models/Setting.js';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Appointment from '../models/Appointment.js';
import Warranty from '../models/Warranty.js';
import InventoryItem from '../models/InventoryItem.js';
import { ApiError } from '../utils/ApiError.js';
import { pkDateFromString, escapeRegex, runInBackground } from '../utils/helpers.js';
import { uploadBuffer } from '../config/cloudinary.js';
import {
  suggestTechnicians, selectAutomaticInstallationSuggestion, checkSlotFree, INSTALLATION_HOURS,
} from '../services/scheduling.js';
import { designSystem, loadPricing } from '../services/estimator.js';
import { matchMeezanPaymentEmail } from '../services/paymentEmailVerification.js';
import {
  notifyOrderPlaced, notifyPaymentProofReceived, notifyPaymentVerified,
  notifyInstallationScheduled, notifyTechnicianAssigned,
} from '../services/notify.js';
import { emitOrderPlaced, emitPaymentVerified, emitPaymentRejected, emitInstallationScheduled } from '../services/events.js';
import { createInAppNotification, notifyAdmins } from '../services/inAppNotifications.js';
import {
  PAYMENT_EMAIL_ATTEMPTS, PAYMENT_RETRY_COOLDOWN_MS, PAYMENT_RETRY_COOLDOWN_SECONDS, RETRYABLE_EMAIL_OUTCOMES,
  canRetryPaymentVerification, paymentProgress,
} from '../services/paymentFlow.js';
import { orderWalletLine, receivedForOrder, walletSummary } from '../services/wallet.js';

const PACKAGE_FIELDS = 'name capacityKw systemType price panels inverter battery warrantyYears specs components';
const CUSTOMER_FIELDS = 'name email phone address';
// True while the customer still has a manual email-check attempt available.
function canRetryEmailCheck(check = {}) {
  return canRetryPaymentVerification(check);
}

function notifyPaymentReviewQueue(order, review = order.payment) {
  return notifyAdmins({
    type: 'payment_review_required',
    title: 'Payment needs manual review',
    text: `${order.orderId}: ${review.amount} PKR needs approval after ${PAYMENT_EMAIL_ATTEMPTS} unsuccessful checks.`,
    link: `/admin/orders/${order.orderId}`,
    payload: { orderId: order.orderId },
  });
}

function verifiedPaymentMessage(progress) {
  if (progress.paidInFull) return 'Payment verified. This order is now paid in full.';
  if (progress.advanceJustCompleted) {
    return `Payment verified. The advance is complete and your order can proceed. The total balance remaining is ${progress.totalRemaining} PKR.`;
  }
  if (progress.complete) {
    return `Payment verified. We received ${progress.received} PKR in total. The order balance remaining is ${progress.totalRemaining} PKR.`;
  }
  return `Payment verified. We received ${progress.received} PKR in total. Pay ${progress.remaining} PKR more to complete the advance.`;
}

// Runs exactly one Meezan email check and records the next customer-controlled retry time.
async function runPaymentEmailCheck(order) {
  const amount = order.payment.amount;
  let result;
  const attempts = (order.payment.verification?.attempts || 0) + 1;
  result = { ...(await matchMeezanPaymentEmail({ amount, reference: '' })), attempts };

  // One bank alert can verify only one order.
  if (result.outcome === 'matched') {
    const alreadyUsed = await Order.exists({
      $or: [
        { _id: { $ne: order._id }, 'payment.verification.emailFingerprint': result.emailFingerprint },
        { 'paymentHistory.emailFingerprint': result.emailFingerprint },
        { 'paymentReviews.verification.emailFingerprint': result.emailFingerprint },
      ],
    });
    if (alreadyUsed) result = { outcome: 'ambiguous', checkedAt: result.checkedAt, attempts: result.attempts };
  }

  const retryAvailable = canRetryEmailCheck(result);
  order.set({
    'payment.verification.outcome': result.outcome,
    'payment.verification.attempts': result.attempts,
    'payment.verification.checkedAt': result.checkedAt,
    'payment.verification.nextRetryAt': retryAvailable ? new Date(Date.now() + PAYMENT_RETRY_COOLDOWN_MS) : undefined,
    'payment.verification.matchedEmailAt': result.matchedEmailAt,
    'payment.verification.emailFingerprint': result.emailFingerprint,
  });
  return result;
}

function settledPaymentStatus(order) {
  const balance = orderWalletLine(order);
  if (balance.paidInFull) return 'fully_paid';
  if (balance.advanceComplete) return 'verified';
  return balance.receivedAmount > 0 ? 'partially_paid' : 'not_submitted';
}

// Moves an exhausted proof into the independent admin queue and frees the
// active submission slot for another customer payment.
function queuePaymentForAdmin(order) {
  const review = order.paymentReviews.create({
    reference: order.payment.reference,
    amount: order.payment.amount,
    proofUrl: order.payment.proofUrl,
    submittedAt: order.payment.submittedAt,
    status: 'pending',
    verification: order.payment.verification?.toObject?.() || order.payment.verification,
  });
  order.paymentReviews.push(review);
  order.set({
    'payment.status': settledPaymentStatus(order),
    'payment.reference': undefined,
    'payment.amount': undefined,
    'payment.proofUrl': undefined,
    'payment.submittedAt': undefined,
    'payment.verification': {},
  });
  return review;
}

// Finalises a unique match, or safely converts a concurrent duplicate fingerprint to admin review.
async function verifyMatchedPayment(order, customer, req) {
  try {
    const progress = await verifySubmittedPayment(order, { method: 'gmail_meezan', customer });
    return { autoVerified: true, order, progress };
  } catch (error) {
    const duplicateEmail = error?.code === 11000 && (
      error?.keyPattern?.['payment.verification.emailFingerprint'] || error?.keyPattern?.['paymentHistory.emailFingerprint']
    );
    if (!duplicateEmail) throw error;
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          'payment.verification.outcome': 'ambiguous',
          'payment.verification.attempts': order.payment.verification.attempts,
          'payment.verification.checkedAt': order.payment.verification.checkedAt,
        },
        $unset: {
          'payment.verification.emailFingerprint': 1,
          'payment.verification.matchedEmailAt': 1,
          'payment.verification.nextRetryAt': 1,
        },
      },
    );
    return { autoVerified: false, order: await findMyOrder(req) };
  }
}

// Parts needed for an order: the designed system's parts list, or the package's.
function orderComponents(order) {
  if (order.system?.custom) return order.system.components || [];
  return order.package?.components || [];
}

// Name and size used in emails: the custom system, or the package for older orders.
function emailSystem(order, pkg) {
  return { name: order.system?.name || pkg?.name, capacityKw: order.system?.capacityKw ?? pkg?.capacityKw };
}

// Checks the "SC-2026-0001" format of an order ID from the URL.
function readOrderId(param) {
  const orderId = String(param || '').toUpperCase();
  if (!/^SC-\d{4}-\d{4,}$/.test(orderId)) throw ApiError.notFound('Order not found');
  return orderId;
}

// =====================================================================
// Customer interface
// =====================================================================

// Finds one of the logged-in customer's orders.
async function findMyOrder(req) {
  const order = await Order.findOne({ orderId: readOrderId(req.params.orderId), customer: req.user._id })
    .populate('package', PACKAGE_FIELDS)
    .populate('installation.technician', 'name phone');
  if (!order) throw ApiError.notFound('Order not found');
  return order;
}

// POST /api/customer/orders — places an order from a saved quote (the option card the customer
// chose: its panel count + inverter, priced again from today's rates) or directly from a fixed package.
export async function createOrder(req, res) {
  const { quoteId, packageId, address, preferredDate, customerNotes } = req.body;

  let quote = null;
  let pkg = null;
  let system;
  if (quoteId) {
    quote = await Quote.findOne({ _id: quoteId, customer: req.user._id });
    if (!quote) throw ApiError.notFound('Quote not found');
    if (quote.order) throw ApiError.conflict('This quote already has a payment in progress. Continue from the linked order.');
    if (quote.status === 'ordered') throw ApiError.conflict('This quote has already been ordered');
    const choice = quote.result.options?.find((o) => o.key === quote.selectedOption);
    if (choice?.panelCount && choice?.inverters?.length) {
      const design = designSystem(choice.panelCount, await loadPricing());
      system = { ...design, custom: true };
    } else {
      // Quote saved before component-based sizing: order its package.
      pkg = await Package.findOne({ _id: choice?.package || quote.result.package, active: true });
      if (!pkg) throw ApiError.badRequest('This package is no longer available. Please calculate a new estimate.');
    }
  } else {
    pkg = await Package.findOne({ _id: packageId, active: true });
    if (!pkg) throw ApiError.badRequest('This package is no longer available. Please choose another one.');
  }
  if (pkg) system = { name: pkg.name, capacityKw: pkg.capacityKw, custom: false };
  const totalAmount = system.custom ? system.price : pkg.price;

  const { advancePaymentPercent } = await Setting.getMany(['advancePaymentPercent']);
  const order = await Order.create({
    customer: req.user._id,
    package: pkg?._id,
    quote: quote?._id,
    system: {
      name: system.name,
      capacityKw: system.capacityKw,
      custom: system.custom,
      panelCount: system.panelCount,
      panelWatts: system.panelWatts,
      inverters: system.inverters,
      inverterLabel: system.inverterLabel,
      breakdown: system.breakdown,
      components: system.components,
    },
    address,
    preferredDate: pkDateFromString(preferredDate),
    customerNotes,
    totalAmount,
    advancePercent: advancePaymentPercent,
    statusHistory: [{ status: 'pending', note: 'Awaiting verified advance payment', by: req.user._id }],
  });

  if (quote) {
    quote.status = 'payment_pending';
    quote.order = order._id;
    await quote.save();
  }

  runInBackground(notifyOrderPlaced({ order, customer: req.user, pkg: emailSystem(order, pkg) }), 'order_placed email');
  emitOrderPlaced({ order, customer: req.user });
  await order.populate('package', PACKAGE_FIELDS);
  res.status(201).json({ success: true, order });
}

// GET /api/customer/orders — the customer's orders, newest first.
export async function listMyOrders(req, res) {
  const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('package', PACKAGE_FIELDS).lean();
  res.json({ success: true, orders });
}

// GET /api/customer/orders/:orderId — one order plus where to send the advance.
export async function getMyOrder(req, res) {
  const order = await findMyOrder(req);
  const { paymentAccounts } = await Setting.getMany(['paymentAccounts']);
  res.json({ success: true, order, paymentAccounts });
}

// GET /api/customer/wallet — verified funds and outstanding balances across active orders.
export async function getMyWallet(req, res) {
  const orders = await Order.find({ customer: req.user._id, status: { $ne: 'cancelled' } })
    .sort({ createdAt: -1 })
    .populate('package', PACKAGE_FIELDS)
    .lean();
  const summary = walletSummary(orders);
  res.json({
    success: true,
    wallet: {
      totalOrderValue: summary.totalOrderValue,
      totalReceived: summary.totalReceived,
      advanceRemaining: summary.advanceRemaining,
      totalRemaining: summary.totalRemaining,
      overdueAmount: summary.overdueAmount,
      settled: summary.settled,
      orders: summary.lines.map(({ order, ...line }) => ({ ...line, order })),
    },
  });
}

// POST /api/customer/orders/:orderId/payment — exact amount + screenshot (to Cloudinary).
export async function submitPayment(req, res) {
  const order = await findMyOrder(req);

  const balance = orderWalletLine(order);
  if (order.status === 'cancelled') throw ApiError.conflict('Payments cannot be added to a cancelled order');
  if (balance.paidInFull) throw ApiError.conflict('This order has already been paid in full');
  const currentCheck = order.payment?.verification || {};
  const replacingFailedProof = order.payment?.status === 'submitted'
    && RETRYABLE_EMAIL_OUTCOMES.includes(currentCheck.outcome)
    && (currentCheck.attempts || 0) < PAYMENT_EMAIL_ATTEMPTS;
  if (order.payment?.status === 'submitted' && !replacingFailedProof) {
    throw ApiError.conflict('A verification check is currently in progress. Please wait for it to finish.');
  }
  if (!req.file && !replacingFailedProof) {
    throw ApiError.badRequest('Please attach a screenshot of the payment', [{ field: 'screenshot', message: 'Attach a screenshot of the payment' }]);
  }

  // Customers only provide the bank screenshot and exact amount. Keep an internal
  // submission id for the audit trail without asking them to transcribe a bank reference.
  const reference = `PAY-${order.orderId}-${Date.now().toString(36).toUpperCase()}`;
  const amount = req.body.amount;
  const maximum = balance.availableToSubmit;
  if (Math.round(amount * 100) > Math.round(maximum * 100)) {
    throw ApiError.badRequest(`The entered amount is more than the available order balance of PKR ${maximum.toLocaleString('en-PK')}`, [
      { field: 'amount', message: 'Enter no more than the remaining order balance' },
    ]);
  }
  const upload = req.file
    ? await uploadBuffer(req.file.buffer, { folder: 'solarcare/payment-proofs', public_id: `${order.orderId}-${Date.now()}` })
    : null;
  const proofUrl = upload?.secure_url || order.payment.proofUrl;

  order.set({
    'payment.receivedAmount': balance.receivedAmount,
    'payment.reference': reference,
    'payment.amount': amount,
    'payment.proofUrl': proofUrl,
    'payment.status': 'submitted',
    'payment.submittedAt': new Date(),
    'payment.rejectReason': undefined,
    'payment.verification.outcome': 'checking',
    'payment.verification.attempts': 0,
    'payment.verification.nextRetryAt': undefined,
    'payment.verification.matchedEmailAt': undefined,
    'payment.verification.emailFingerprint': undefined,
  });
  order.paymentHistory.push({
    action: 'submitted', reference, amount, proofUrl, by: req.user._id,
    note: replacingFailedProof ? 'Customer replaced the amount and screenshot after an unsuccessful check' : undefined,
  });
  await order.save();

  const emailCheck = await runPaymentEmailCheck(order);

  if (emailCheck.outcome === 'matched') {
    const result = await verifyMatchedPayment(order, req.user, req);
    if (result.autoVerified) {
      return res.json({
        success: true,
        autoVerified: true,
        paymentProgress: result.progress,
        message: verifiedPaymentMessage(result.progress),
        order: result.order,
      });
    }
    const review = queuePaymentForAdmin(result.order);
    await result.order.save();
    runInBackground(notifyPaymentProofReceived({ order: result.order, customer: req.user, pkg: emailSystem(result.order, result.order.package), notifyCustomer: false, payment: review }), 'payment_proof admin email');
    runInBackground(notifyPaymentReviewQueue(result.order, review), 'payment admin in-app notification');
    return res.json({ success: true, autoVerified: false, message: 'Payment was sent for admin approval.', order: result.order });
  }

  let queuedReview;
  const retryAvailable = canRetryEmailCheck(emailCheck);
  if (!retryAvailable) queuedReview = queuePaymentForAdmin(order);
  await order.save();
  runInBackground(
    notifyPaymentProofReceived({
      order,
      customer: req.user,
      pkg: emailSystem(order, order.package),
      notifyCustomer: false,
      notifyAdmin: !retryAvailable,
      payment: queuedReview || order.payment,
    }),
    'payment_proof emails',
  );
  if (!retryAvailable) runInBackground(notifyPaymentReviewQueue(order, queuedReview), 'payment admin in-app notification');
  return res.json({
    success: true,
    autoVerified: false,
    retryAvailable,
    message: retryAvailable
      ? `No matching Meezan credit email was found (attempt ${emailCheck.attempts} of ${PAYMENT_EMAIL_ATTEMPTS}). You can retry after ${PAYMENT_RETRY_COOLDOWN_SECONDS} seconds.`
      : 'Payment proof was sent for admin approval.',
    order,
  });
}

// POST /api/customer/orders/:orderId/payment/retry — one customer-triggered check after a 15-second cooldown.
export async function retryPaymentVerification(req, res) {
  const current = await findMyOrder(req);
  const check = current.payment?.verification || {};
  if (current.status === 'cancelled' || current.payment?.status !== 'submitted') {
    throw ApiError.conflict('This payment is not waiting for verification');
  }
  if (!RETRYABLE_EMAIL_OUTCOMES.includes(check.outcome) || (check.attempts || 0) >= PAYMENT_EMAIL_ATTEMPTS) {
    throw ApiError.conflict('No more automatic checks are available. This payment is waiting for admin approval.');
  }
  const nextRetryAt = check.nextRetryAt ? new Date(check.nextRetryAt) : new Date(0);
  if (nextRetryAt > new Date()) {
    const seconds = Math.max(1, Math.ceil((nextRetryAt.getTime() - Date.now()) / 1000));
    throw ApiError.conflict(`Please wait ${seconds} second${seconds === 1 ? '' : 's'} before retrying.`);
  }

  // Claim this attempt atomically so double-clicks cannot consume two attempts.
  const order = await Order.findOneAndUpdate(
    {
      _id: current._id,
      customer: req.user._id,
      status: { $ne: 'cancelled' },
      'payment.status': 'submitted',
      'payment.verification.outcome': check.outcome,
      'payment.verification.attempts': check.attempts,
    },
    { $set: { 'payment.verification.outcome': 'checking' } },
    { new: true },
  ).populate('package', PACKAGE_FIELDS);
  if (!order) throw ApiError.conflict('A verification check is already in progress. Please refresh the page.');

  const emailCheck = await runPaymentEmailCheck(order);
  if (emailCheck.outcome === 'matched') {
    const result = await verifyMatchedPayment(order, req.user, req);
    if (result.autoVerified) {
      return res.json({
        success: true,
        autoVerified: true,
        retryAvailable: false,
        paymentProgress: result.progress,
        message: verifiedPaymentMessage(result.progress),
        order: result.order,
      });
    }
    const review = queuePaymentForAdmin(result.order);
    await result.order.save();
    runInBackground(
      notifyPaymentProofReceived({ order: result.order, customer: req.user, pkg: emailSystem(result.order, result.order.package), notifyCustomer: false, payment: review }),
      'payment_proof admin email',
    );
    runInBackground(notifyPaymentReviewQueue(result.order, review), 'payment admin in-app notification');
    return res.json({ success: true, autoVerified: false, retryAvailable: false, message: 'Payment was sent for admin approval.', order: result.order });
  }

  const retryAvailable = canRetryEmailCheck(emailCheck);
  let queuedReview;
  if (!retryAvailable) queuedReview = queuePaymentForAdmin(order);
  await order.save();
  if (!retryAvailable) {
    runInBackground(
      notifyPaymentProofReceived({ order, customer: req.user, pkg: emailSystem(order, order.package), notifyCustomer: false, payment: queuedReview }),
      'payment_proof admin email',
    );
    runInBackground(notifyPaymentReviewQueue(order, queuedReview), 'payment admin in-app notification');
  }
  return res.json({
    success: true,
    autoVerified: false,
    retryAvailable,
    message: retryAvailable
      ? `No matching Meezan credit email was found (attempt ${emailCheck.attempts} of ${PAYMENT_EMAIL_ATTEMPTS}). You can retry after ${PAYMENT_RETRY_COOLDOWN_SECONDS} seconds.`
      : `No match was found after ${PAYMENT_EMAIL_ATTEMPTS} attempts. The payment was sent for admin approval.`,
    order,
  });
}

// Name of what an order is for (designed system or package).
const systemNameOf = (order) => order.system?.name || order.package?.name || 'Solar system';

// GET /api/customer/receipts — payment receipts (RC-) and installation receipts (IR-), newest first.
export async function listMyReceipts(req, res) {
  const orders = await Order.find({
    customer: req.user._id,
    $or: [
      { 'payment.receiptNo': { $exists: true } },
      { 'payment.receivedAmount': { $gt: 0 } },
      { 'payment.status': { $in: ['verified', 'fully_paid'] } },
      { 'installation.receiptNo': { $exists: true } },
    ],
  })
    .populate('package', 'name')
    .lean();
  const receipts = [];
  for (const o of orders) {
    const received = receivedForOrder(o);
    if (received > 0 && o.payment?.verifiedAt) {
      receipts.push({ type: 'payment', receiptNo: o.payment.receiptNo || `RC-${o.orderId.slice(3)}`, orderId: o.orderId, system: systemNameOf(o), date: o.payment.verifiedAt, amount: received });
    }
    if (o.installation?.receiptNo) {
      receipts.push({ type: 'installation', receiptNo: o.installation.receiptNo, orderId: o.orderId, system: systemNameOf(o), date: o.installation.completedAt, amount: o.totalAmount });
    }
  }
  receipts.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json({ success: true, receipts });
}

// GET /api/customer/receipts/:receiptNo — one receipt with everything the printable page shows.
export async function getMyReceipt(req, res) {
  const receiptNo = String(req.params.receiptNo || '').toUpperCase();
  if (!/^(RC|IR)-\d{4}-\d{4,}$/.test(receiptNo)) throw ApiError.notFound('Receipt not found');
  const isPayment = receiptNo.startsWith('RC-');
  const receiptFilter = isPayment
    ? { $or: [{ 'payment.receiptNo': receiptNo }, { orderId: `SC-${receiptNo.slice(3)}` }] }
    : { 'installation.receiptNo': receiptNo };
  const order = await Order.findOne({ customer: req.user._id, ...receiptFilter })
    .populate('package', 'name capacityKw')
    .populate('customer', 'name email phone')
    .populate('installation.technician', 'name')
    .lean();
  const received = order ? receivedForOrder(order) : 0;
  if (!order || (isPayment && (!received || !order.payment?.verifiedAt))) throw ApiError.notFound('Receipt not found');

  const advancePaid = received;
  const receipt = {
    type: isPayment ? 'payment' : 'installation',
    receiptNo,
    date: isPayment ? order.payment.verifiedAt : order.installation.completedAt,
    orderId: order.orderId,
    system: systemNameOf(order),
    capacityKw: order.system?.capacityKw ?? order.package?.capacityKw,
    customer: order.customer,
    address: order.address,
    totalAmount: order.totalAmount,
    advancePercent: order.advancePercent,
    payment: {
      receiptNo: order.payment?.receiptNo || (received > 0 ? `RC-${order.orderId.slice(3)}` : undefined),
      amount: advancePaid,
      reference: order.payment?.reference,
      verifiedAt: order.payment?.verifiedAt,
    },
    balanceDue: order.totalAmount - advancePaid,
  };
  if (!isPayment) {
    const warranty = await Warranty.findOne({ order: order._id }).lean();
    receipt.technician = order.installation.technician?.name;
    receipt.equipment = warranty?.equipment || [];
    receipt.warrantyId = warranty?._id;
  }
  res.json({ success: true, receipt });
}

// GET /api/customer/service-history — per order: the installation and every service visit with
// technician, date, work done and photos.
export async function getMyServiceHistory(req, res) {
  const orders = await Order.find({ customer: req.user._id, status: { $ne: 'cancelled' } })
    .sort({ createdAt: -1 })
    .populate('package', 'name')
    .populate('installation.technician', 'name')
    .lean();
  const history = orders
    .map((o) => {
      const records = [];
      if (o.installation?.completedAt) {
        records.push({
          type: 'installation',
          date: o.installation.completedAt,
          technician: o.installation.technician?.name,
          title: 'Installation',
          workDone: o.installation.notes || `Installed the ${systemNameOf(o)}.`,
          photos: o.installation.photos || [],
          receiptNo: o.installation.receiptNo,
        });
      }
      for (const h of o.serviceHistory || []) {
        records.push({ type: 'service', date: h.date, technician: h.technicianName, title: `Service visit — ${h.problem}`, workDone: h.workDone, photos: h.photos || [], ticketId: h.ticketId });
      }
      records.sort((a, b) => new Date(b.date) - new Date(a.date));
      return { orderId: o.orderId, system: systemNameOf(o), status: o.status, records };
    })
    .filter((o) => o.records.length);
  res.json({ success: true, history });
}

// =====================================================================
// Admin interface
// =====================================================================

// Finds any order by its readable ID, with customer and package.
async function findOrder(param) {
  const order = await Order.findOne({ orderId: readOrderId(param) }).populate('customer', CUSTOMER_FIELDS).populate('package', PACKAGE_FIELDS);
  if (!order) throw ApiError.notFound('Order not found');
  return order;
}

// GET /api/admin/orders?status=&payment=&q= — filtered order list with counts per status.
export async function listOrders(req, res) {
  const { status, payment, q } = req.query;
  const filter = {};
  const conditions = [];
  if (status && ORDER_STATUSES.includes(status)) filter.status = status;
  if (payment && PAYMENT_STATUSES.includes(payment)) {
    if (payment === 'submitted') {
      conditions.push({
        $or: [
          { 'paymentReviews': { $elemMatch: { status: 'pending' } } },
          {
            'payment.status': 'submitted',
            $or: [
              { 'payment.verification.attempts': { $gte: PAYMENT_EMAIL_ATTEMPTS } },
              { 'payment.verification.outcome': { $exists: false } },
            ],
          },
        ],
      });
    } else filter['payment.status'] = payment;
  }

  if (q && String(q).trim()) {
    const search = new RegExp(escapeRegex(String(q).trim()), 'i');
    const customers = await User.find({ role: 'customer', $or: [{ name: search }, { email: search }, { phone: search }] }, '_id').lean();
    conditions.push({ $or: [{ orderId: search }, { customer: { $in: customers.map((c) => c._id) } }] });
  }
  if (conditions.length) filter.$and = conditions;

  const [orders, counts] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('customer', 'name email phone')
      .populate('package', 'name capacityKw')
      .populate('installation.technician', 'name')
      .lean(),
    Order.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  res.json({ success: true, orders, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
}

// GET /api/admin/orders/:orderId — full order details with history and stock check.
export async function getOrder(req, res) {
  const order = await findOrder(req.params.orderId);
  await order.populate([
    { path: 'statusHistory.by', select: 'name role' },
    { path: 'paymentHistory.by', select: 'name role' },
    { path: 'payment.verifiedBy', select: 'name' },
    { path: 'paymentReviews.reviewedBy', select: 'name' },
    { path: 'installation.technician', select: 'name phone email' },
    { path: 'installation.appointment' },
    { path: 'quote', select: 'inputs result.recommendedKw result.requiredKw createdAt' },
  ]);
  const stock = await InventoryItem.checkStock(orderComponents(order));
  res.json({ success: true, order, stock });
}

// Stops if there is no payment proof waiting for a decision.
function requireSubmittedProof(order) {
  if (order.payment?.status !== 'submitted') {
    throw ApiError.conflict(
      ['verified', 'fully_paid'].includes(order.payment?.status) ? 'This payment has already been verified' : 'There is no payment proof waiting for verification',
    );
  }
}

async function createInstallationSchedule({ order, customer, technician, start, stock, notes, byUserId, automatic = false }) {
  const addressText = [order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ');
  const appointment = await Appointment.create({
    type: 'installation',
    order: order._id,
    technician: technician._id,
    customer: customer._id,
    scheduledAt: start,
    durationHours: INSTALLATION_HOURS,
    location: {
      address: addressText,
      mapUrl: order.address?.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`,
    },
    equipment: stock.lines.map((line) => `${line.needed} × ${line.name}`),
    notes,
    statusHistory: [{ status: 'scheduled', by: byUserId }],
  });

  const reservedItems = await InventoryItem.reserveForOrder(orderComponents(order), order, byUserId);
  await TechnicianProfile.updateOne({ user: technician._id }, { $inc: { activeJobs: 1 } });

  order.set({
    status: 'scheduled',
    'installation.technician': technician._id,
    'installation.appointment': appointment._id,
    'installation.scheduledAt': start,
    'installation.schedulingMethod': automatic ? 'automatic' : 'admin',
    'installation.reservedItems': reservedItems,
  });
  order.statusHistory.push({
    status: 'scheduled',
    note: `${automatic ? 'Automatically assigned' : 'Installation with'} ${technician.name}${!stock.ok ? ' (scheduled despite stock shortage)' : ''}`,
    by: byUserId,
  });
  await order.save();

  const emailData = { order, customer, pkg: emailSystem(order, order.package), technician, appointment, reservedItems };
  runInBackground(notifyInstallationScheduled(emailData), 'installation_scheduled email');
  runInBackground(notifyTechnicianAssigned(emailData), 'technician_assigned email');
  runInBackground(createInAppNotification({
    userId: technician._id,
    type: 'installation_assigned',
    title: 'New installation assigned',
    text: `${order.orderId} · ${new Date(start).toLocaleString('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi',
    })}`,
    link: `/technician/jobs/${appointment._id}`,
    payload: { orderId: order.orderId, appointmentId: appointment._id },
  }), 'technician installation in-app notification');
  emitInstallationScheduled({ order, customer, technician, appointment });
  return { appointment, reservedItems };
}

async function reportAutomaticSchedulingIssue(order, reason) {
  console.warn(`[scheduling] ${order.orderId} was not scheduled automatically: ${reason}`);
  try {
    await notifyAdmins({
      type: 'automatic_scheduling_failed',
      title: 'Automatic scheduling needs attention',
      text: `${order.orderId}: ${reason}`,
      link: `/admin/orders/${order.orderId}`,
      payload: { orderId: order.orderId, reason },
    });
  } catch (error) {
    console.warn(`[scheduling] could not notify admins about ${order.orderId}: ${error.message}`);
  }
}

// Runs immediately when the required advance is completed. A failure here never rolls
// back a valid payment; instead the order remains in the admin scheduling fallback queue.
async function autoScheduleInstallation(order, customer) {
  try {
    if (order.status !== 'payment_verified' || order.installation?.appointment) return null;
    const stock = await InventoryItem.checkStock(orderComponents(order));
    if (!stock.ok) {
      const missing = stock.lines.filter((line) => line.short > 0).map((line) => `${line.name} (short ${line.short} ${line.unit})`).join(', ');
      await reportAutomaticSchedulingIssue(order, `Stock is unavailable: ${missing}`);
      return null;
    }

    const suggestions = await suggestTechnicians(order, order.package);
    const choice = selectAutomaticInstallationSuggestion(suggestions, order.preferredDate);
    if (!choice) {
      await reportAutomaticSchedulingIssue(order, 'No qualified technician has a free installation slot in the next 30 days.');
      return null;
    }

    const technician = await User.findOne({ _id: choice.technician._id, role: 'technician', isActive: true });
    if (!technician) {
      await reportAutomaticSchedulingIssue(order, 'The suggested technician is no longer active.');
      return null;
    }
    const start = new Date(choice.earliestSlot);
    const slotProblem = await checkSlotFree(technician._id, start);
    if (slotProblem) {
      await reportAutomaticSchedulingIssue(order, `The selected slot became unavailable: ${slotProblem}`);
      return null;
    }

    const notes = ['Automatically scheduled after advance payment verification', order.customerNotes].filter(Boolean).join('. ');
    return createInstallationSchedule({ order, customer, technician, start, stock, notes, automatic: true });
  } catch (error) {
    await reportAutomaticSchedulingIssue(order, error.message || 'An unexpected scheduling error occurred.');
    return null;
  }
}

// Shared state transition for a manual approval or a unique Gmail/Meezan match.
async function verifyPayment(order, submission, { method, customer, verifiedBy, consumeCurrent = false }) {
  if (!submission) throw ApiError.conflict('There is no payment proof waiting for verification');
  const now = new Date();
  const automated = method === 'gmail_meezan';
  const previousStatus = order.status;
  const progress = paymentProgress(order, submission.amount);
  const update = {
    'payment.receivedAmount': progress.received,
    'payment.verifiedBy': verifiedBy,
    'payment.verifiedAt': now,
    'payment.rejectReason': undefined,
    'payment.receiptNo': order.payment.receiptNo || `RC-${order.orderId.slice(3)}`,
    status: previousStatus === 'pending' && progress.complete ? 'payment_verified' : previousStatus,
  };
  if (consumeCurrent || order.payment?.status !== 'submitted') {
    update['payment.status'] = progress.paidInFull ? 'fully_paid' : progress.complete ? 'verified' : 'partially_paid';
  }
  if (consumeCurrent) update['payment.verification.method'] = method;
  order.set(update);
  order.paymentHistory.push({
    action: 'verified',
    reference: submission.reference,
    amount: submission.amount,
    proofUrl: submission.proofUrl,
    note: automated ? 'Auto-verified from a unique recent Meezan credit email' : 'Approved by admin',
    receivedTotal: progress.received,
    remainingAmount: progress.totalRemaining,
    emailFingerprint: automated ? submission.verification?.emailFingerprint : undefined,
    by: verifiedBy,
    at: now,
  });
  if (progress.advanceJustCompleted) {
    order.statusHistory.push({
      status: 'payment_verified',
      note: automated ? 'Required payment completed from Meezan email' : 'Required payment completed',
      by: verifiedBy,
      at: now,
    });
  }
  await order.save();
  runInBackground(notifyPaymentVerified({ order, customer, pkg: emailSystem(order, order.package), progress, payment: submission }), 'payment_verified email');
  runInBackground(createInAppNotification({
    userId: customer._id,
    type: progress.paidInFull ? 'order_paid_in_full' : progress.advanceJustCompleted ? 'payment_verified' : 'payment_partially_verified',
    title: progress.paidInFull ? 'Order paid in full' : progress.advanceJustCompleted ? 'Advance complete' : 'Payment approved — balance remaining',
    text: progress.paidInFull
      ? `Your full payment for ${order.orderId} is complete.`
      : progress.complete
        ? `${submission.amount} PKR was approved. Your advance is complete and ${progress.totalRemaining} PKR remains on the order.`
        : `${submission.amount} PKR was approved. Pay ${progress.remaining} PKR more to complete the advance for ${order.orderId}.`,
    link: '/customer/wallet',
    payload: { orderId: order.orderId, received: progress.received, advanceRemaining: progress.remaining, totalRemaining: progress.totalRemaining },
  }), 'payment in-app notification');
  if (progress.advanceJustCompleted) {
    if (order.quote) {
      try {
        await Quote.updateOne({ _id: order.quote }, { $set: { status: 'ordered', order: order._id } });
      } catch (error) {
        console.warn(`[quotes] could not mark the quote for ${order.orderId} as ordered: ${error.message}`);
      }
    }
    emitPaymentVerified({ order, customer, method: automated ? 'gmail_meezan' : 'admin' });
    await autoScheduleInstallation(order, customer);
  }
  return progress;
}

async function verifySubmittedPayment(order, options) {
  requireSubmittedProof(order);
  return verifyPayment(order, order.payment, { ...options, consumeCurrent: true });
}

// POST /api/admin/orders/:orderId/payment/approve — Payment Verified + receipt email.
export async function approvePayment(req, res) {
  const order = await findOrder(req.params.orderId);
  const progress = await verifySubmittedPayment(order, { method: 'admin', customer: order.customer, verifiedBy: req.user._id });
  res.json({ success: true, order, paymentProgress: progress });
}

// POST /api/admin/orders/:orderId/payment/reject — rejects with a reason; the customer can resubmit.
export async function rejectPayment(req, res) {
  const order = await findOrder(req.params.orderId);
  requireSubmittedProof(order);

  const now = new Date();
  order.set({ 'payment.status': 'rejected', 'payment.rejectReason': req.body.reason, 'payment.rejectedAt': now });
  order.paymentHistory.push({ action: 'rejected', reference: order.payment.reference, amount: order.payment.amount, proofUrl: order.payment.proofUrl, note: req.body.reason, by: req.user._id, at: now });
  await order.save();

  runInBackground(createInAppNotification({ userId: order.customer._id, type: 'payment_rejected', title: 'Payment proof rejected', text: `Your payment proof for ${order.orderId} was rejected: ${req.body.reason}`, link: `/customer/orders/${order.orderId}` }), 'payment rejected in-app notification');
  emitPaymentRejected({ order, customer: order.customer });
  res.json({ success: true, order });
}

function pendingReview(order, reviewId) {
  const review = order.paymentReviews?.id(reviewId);
  if (!review || review.status !== 'pending') throw ApiError.conflict('This payment proof is no longer waiting for verification');
  return review;
}

// Admin decisions for queued proofs do not disturb a newer active customer attempt.
export async function approvePaymentReview(req, res) {
  const order = await findOrder(req.params.orderId);
  const review = pendingReview(order, req.params.reviewId);
  review.status = 'approved';
  review.reviewedBy = req.user._id;
  review.reviewedAt = new Date();
  const progress = await verifyPayment(order, review, { method: 'admin', customer: order.customer, verifiedBy: req.user._id });
  res.json({ success: true, order, paymentProgress: progress });
}

export async function rejectPaymentReview(req, res) {
  const order = await findOrder(req.params.orderId);
  const review = pendingReview(order, req.params.reviewId);
  const now = new Date();
  review.status = 'rejected';
  review.reviewedBy = req.user._id;
  review.reviewedAt = now;
  review.rejectReason = req.body.reason;
  order.paymentHistory.push({ action: 'rejected', reference: review.reference, amount: review.amount, proofUrl: review.proofUrl, note: req.body.reason, by: req.user._id, at: now });
  await order.save();
  runInBackground(createInAppNotification({ userId: order.customer._id, type: 'payment_rejected', title: 'Payment proof rejected', text: `Your payment proof for ${order.orderId} was rejected: ${req.body.reason}`, link: `/customer/orders/${order.orderId}` }), 'payment rejected in-app notification');
  emitPaymentRejected({ order, customer: order.customer });
  res.json({ success: true, order });
}

// GET /api/admin/orders/:orderId/schedule-suggestions — stock check + ranked technicians.
export async function getScheduleSuggestions(req, res) {
  const order = await findOrder(req.params.orderId);
  if (order.status !== 'payment_verified') throw ApiError.conflict('Only orders with a verified payment can be scheduled');
  const [stock, suggestions] = await Promise.all([
    InventoryItem.checkStock(orderComponents(order)),
    suggestTechnicians(order, order.package),
  ]);
  res.json({ success: true, stock, suggestions, durationHours: INSTALLATION_HOURS });
}

// POST /api/admin/orders/:orderId/schedule — creates the appointment, reserves stock, sends emails.
export async function scheduleOrder(req, res) {
  const order = await findOrder(req.params.orderId);
  if (order.status !== 'payment_verified') throw ApiError.conflict('Only orders with a verified payment can be scheduled');

  const { technicianId, scheduledAt, allowShortage, notes } = req.body;
  const technician = await User.findOne({ _id: technicianId, role: 'technician', isActive: true });
  if (!technician) throw ApiError.badRequest('Choose an active technician', [{ field: 'technicianId', message: 'Choose an active technician' }]);

  const start = new Date(scheduledAt);
  if (start <= new Date()) throw ApiError.badRequest('The installation time must be in the future', [{ field: 'scheduledAt', message: 'Choose a future date and time' }]);
  const slotProblem = await checkSlotFree(technician._id, start);
  if (slotProblem) throw ApiError.conflict(slotProblem, [{ field: 'scheduledAt', message: slotProblem }]);

  // Inventory first: refuse when short unless the admin explicitly accepts the shortage.
  const components = orderComponents(order);
  const stock = await InventoryItem.checkStock(components);
  if (!stock.ok && !allowShortage) {
    const short = stock.lines.filter((l) => l.short > 0).map((l) => `${l.name} (short ${l.short} ${l.unit})`);
    throw ApiError.conflict(`Not enough stock: ${short.join(', ')}. Restock first or confirm scheduling anyway.`, [
      { field: 'allowShortage', message: 'Stock is short' },
    ]);
  }

  const { appointment } = await createInstallationSchedule({
    order,
    customer: order.customer,
    technician,
    start,
    stock,
    notes,
    byUserId: req.user._id,
  });

  res.json({ success: true, order, appointment, stockWarning: !stock.ok });
}

// PATCH /api/admin/orders/:orderId/payment-due { dueDate: "YYYY-MM-DD" | null } — last day to pay the
// balance. Only a passed due date with money still unpaid stops the customer's normal tickets.
export async function setPaymentDueDate(req, res) {
  const order = await findOrder(req.params.orderId);
  order.paymentDueDate = req.body.dueDate ? pkDateFromString(req.body.dueDate) : undefined;
  await order.save();
  res.json({ success: true, paymentDueDate: order.paymentDueDate || null });
}
