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
import { config } from '../config/env.js';
import { suggestTechnicians, checkSlotFree, INSTALLATION_HOURS } from '../services/scheduling.js';
import { designSystem, loadPricing } from '../services/estimator.js';
import { matchMeezanPaymentEmail } from '../services/paymentEmailVerification.js';
import {
  notifyOrderPlaced, notifyPaymentProofReceived, notifyPaymentVerified, notifyPaymentRejected,
  notifyInstallationScheduled, notifyTechnicianAssigned,
} from '../services/notify.js';

const PACKAGE_FIELDS = 'name capacityKw systemType price panels inverter battery warrantyYears specs components';
const CUSTOMER_FIELDS = 'name email phone address';
const PAYMENT_EMAIL_ATTEMPTS = 3;

// Waits briefly between bank-email checks so a newly generated alert has time to arrive.
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Tries a recent Meezan credit match up to three times before returning the admin fallback.
async function checkPaymentEmailWithRetries({ amount, reference }) {
  let result;
  for (let attempt = 1; attempt <= PAYMENT_EMAIL_ATTEMPTS; attempt += 1) {
    result = { ...(await matchMeezanPaymentEmail({ amount, reference })), attempts: attempt };
    if (!['no_match', 'unavailable'].includes(result.outcome) || attempt === PAYMENT_EMAIL_ATTEMPTS) break;
    await wait(config.paymentEmail.retrySeconds * 1000);
  }
  return result;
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
    if (quote.status === 'ordered') throw ApiError.conflict('An order has already been placed for this quote');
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
    statusHistory: [{ status: 'pending', note: 'Order placed', by: req.user._id }],
  });

  if (quote) {
    quote.status = 'ordered';
    quote.order = order._id;
    await quote.save();
  }

  runInBackground(notifyOrderPlaced({ order, customer: req.user, pkg: emailSystem(order, pkg) }), 'order_placed email');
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

// POST /api/customer/orders/:orderId/payment — transaction reference + screenshot (to Cloudinary).
export async function submitPayment(req, res) {
  const order = await findMyOrder(req);

  if (order.status !== 'pending') throw ApiError.conflict('The payment for this order has already been verified');
  if (order.payment?.status === 'submitted') throw ApiError.conflict('Your payment proof is already waiting for verification');
  if (!req.file) {
    throw ApiError.badRequest('Please attach a screenshot of the payment', [{ field: 'screenshot', message: 'Attach a screenshot of the payment' }]);
  }

  // The same bank/wallet reference cannot be used for two orders.
  const reference = req.body.reference;
  const amount = req.body.amount;
  const usedElsewhere = await Order.exists({ _id: { $ne: order._id }, 'payment.reference': reference, 'payment.status': { $ne: 'rejected' } });
  if (usedElsewhere) {
    throw ApiError.conflict('This transaction reference has already been used for another order', [
      { field: 'reference', message: 'This reference has already been used' },
    ]);
  }

  const upload = await uploadBuffer(req.file.buffer, { folder: 'solarcare/payment-proofs', public_id: `${order.orderId}-${Date.now()}` });

  order.set({
    'payment.reference': reference,
    'payment.amount': amount,
    'payment.proofUrl': upload.secure_url,
    'payment.status': 'submitted',
    'payment.submittedAt': new Date(),
    'payment.rejectReason': undefined,
    'payment.verification.outcome': 'checking',
    'payment.verification.attempts': 0,
  });
  order.paymentHistory.push({ action: 'submitted', reference, amount, proofUrl: upload.secure_url, by: req.user._id });
  await order.save();

  let emailCheck;
  if (Math.round(amount * 100) !== Math.round(order.advanceAmount * 100)) {
    emailCheck = { outcome: 'amount_mismatch', checkedAt: new Date(), attempts: 0 };
  } else {
    emailCheck = await checkPaymentEmailWithRetries({ amount, reference });
  }

  // One bank alert can verify only one order. A duplicate or race remains pending for admin review.
  if (emailCheck.outcome === 'matched') {
    const alreadyUsed = await Order.exists({
      _id: { $ne: order._id },
      'payment.verification.emailFingerprint': emailCheck.emailFingerprint,
    });
    if (alreadyUsed) emailCheck = { outcome: 'ambiguous', checkedAt: emailCheck.checkedAt, attempts: emailCheck.attempts };
  }

  order.set({
    'payment.verification.outcome': emailCheck.outcome,
    'payment.verification.attempts': emailCheck.attempts,
    'payment.verification.checkedAt': emailCheck.checkedAt,
    'payment.verification.matchedEmailAt': emailCheck.matchedEmailAt,
    'payment.verification.emailFingerprint': emailCheck.emailFingerprint,
  });

  if (emailCheck.outcome === 'matched') {
    try {
      await verifySubmittedPayment(order, { method: 'gmail_meezan', customer: req.user });
      return res.json({
        success: true,
        autoVerified: true,
        message: 'Payment matched a recent Meezan credit alert and was verified automatically.',
        order,
      });
    } catch (error) {
      // A concurrent submission may claim the same unique email fingerprint first.
      if (error?.code !== 11000 || !error?.keyPattern?.['payment.verification.emailFingerprint']) throw error;
      await Order.updateOne(
        { _id: order._id },
        {
          $set: {
            'payment.verification.outcome': 'ambiguous',
            'payment.verification.attempts': emailCheck.attempts,
            'payment.verification.checkedAt': emailCheck.checkedAt,
          },
          $unset: {
            'payment.verification.emailFingerprint': 1,
            'payment.verification.matchedEmailAt': 1,
          },
        },
      );
      const pendingOrder = await findMyOrder(req);
      runInBackground(notifyPaymentProofReceived({ order: pendingOrder, customer: req.user, pkg: emailSystem(pendingOrder, pendingOrder.package) }), 'payment_proof emails');
      return res.json({
        success: true,
        autoVerified: false,
        message: `Payment could not be auto-verified after ${emailCheck.attempts} email checks and was sent for admin approval.`,
        order: pendingOrder,
      });
    }
  }

  await order.save();
  runInBackground(notifyPaymentProofReceived({ order, customer: req.user, pkg: emailSystem(order, order.package) }), 'payment_proof emails');
  return res.json({
    success: true,
    autoVerified: false,
    message: emailCheck.attempts
      ? `Payment could not be auto-verified after ${emailCheck.attempts} email checks and was sent for admin approval.`
      : 'Payment proof was sent for admin approval.',
    order,
  });
}

// Name of what an order is for (designed system or package).
const systemNameOf = (order) => order.system?.name || order.package?.name || 'Solar system';

// GET /api/customer/receipts — payment receipts (RC-) and installation receipts (IR-), newest first.
export async function listMyReceipts(req, res) {
  const orders = await Order.find({ customer: req.user._id, $or: [{ 'payment.receiptNo': { $exists: true } }, { 'installation.receiptNo': { $exists: true } }] })
    .populate('package', 'name')
    .lean();
  const receipts = [];
  for (const o of orders) {
    if (o.payment?.receiptNo && o.payment.status === 'verified') {
      receipts.push({ type: 'payment', receiptNo: o.payment.receiptNo, orderId: o.orderId, system: systemNameOf(o), date: o.payment.verifiedAt, amount: o.payment.amount ?? o.advanceAmount });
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
  const order = await Order.findOne({ customer: req.user._id, [isPayment ? 'payment.receiptNo' : 'installation.receiptNo']: receiptNo })
    .populate('package', 'name capacityKw')
    .populate('customer', 'name email phone')
    .populate('installation.technician', 'name')
    .lean();
  if (!order || (isPayment && order.payment?.status !== 'verified')) throw ApiError.notFound('Receipt not found');

  const advancePaid = order.payment?.status === 'verified' ? (order.payment.amount ?? order.advanceAmount) : 0;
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
      receiptNo: order.payment?.receiptNo,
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
  if (status && ORDER_STATUSES.includes(status)) filter.status = status;
  if (payment && PAYMENT_STATUSES.includes(payment)) {
    filter['payment.status'] = payment;
    if (payment === 'submitted') filter['payment.verification.outcome'] = { $ne: 'checking' };
  }

  if (q && String(q).trim()) {
    const search = new RegExp(escapeRegex(String(q).trim()), 'i');
    const customers = await User.find({ role: 'customer', $or: [{ name: search }, { email: search }, { phone: search }] }, '_id').lean();
    filter.$or = [{ orderId: search }, { customer: { $in: customers.map((c) => c._id) } }];
  }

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
      order.payment?.status === 'verified' ? 'This payment has already been verified' : 'There is no payment proof waiting for verification',
    );
  }
}

// Shared state transition for a manual approval or a unique Gmail/Meezan match.
async function verifySubmittedPayment(order, { method, customer, verifiedBy }) {
  requireSubmittedProof(order);
  const now = new Date();
  const automated = method === 'gmail_meezan';
  order.set({
    'payment.status': 'verified',
    'payment.verifiedBy': verifiedBy,
    'payment.verifiedAt': now,
    'payment.rejectReason': undefined,
    'payment.receiptNo': `RC-${order.orderId.slice(3)}`,
    'payment.verification.method': method,
    status: 'payment_verified',
  });
  order.paymentHistory.push({
    action: 'verified',
    reference: order.payment.reference,
    amount: order.payment.amount,
    proofUrl: order.payment.proofUrl,
    note: automated ? 'Auto-verified from a unique recent Meezan credit email' : undefined,
    by: verifiedBy,
    at: now,
  });
  order.statusHistory.push({
    status: 'payment_verified',
    note: automated ? `Advance auto-verified from Meezan email (ref ${order.payment.reference})` : `Advance verified (ref ${order.payment.reference})`,
    by: verifiedBy,
    at: now,
  });
  await order.save();
  runInBackground(notifyPaymentVerified({ order, customer, pkg: emailSystem(order, order.package) }), 'payment_verified email');
}

// POST /api/admin/orders/:orderId/payment/approve — Payment Verified + receipt email.
export async function approvePayment(req, res) {
  const order = await findOrder(req.params.orderId);
  await verifySubmittedPayment(order, { method: 'admin', customer: order.customer, verifiedBy: req.user._id });
  res.json({ success: true, order });
}

// POST /api/admin/orders/:orderId/payment/reject — rejects with a reason; the customer can resubmit.
export async function rejectPayment(req, res) {
  const order = await findOrder(req.params.orderId);
  requireSubmittedProof(order);

  const now = new Date();
  order.set({ 'payment.status': 'rejected', 'payment.rejectReason': req.body.reason, 'payment.rejectedAt': now });
  order.paymentHistory.push({ action: 'rejected', reference: order.payment.reference, amount: order.payment.amount, proofUrl: order.payment.proofUrl, note: req.body.reason, by: req.user._id, at: now });
  await order.save();

  runInBackground(notifyPaymentRejected({ order, customer: order.customer, pkg: emailSystem(order, order.package) }), 'payment_rejected email');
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

  const addressText = [order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ');
  const appointment = await Appointment.create({
    type: 'installation',
    order: order._id,
    technician: technician._id,
    customer: order.customer._id,
    scheduledAt: start,
    durationHours: INSTALLATION_HOURS,
    location: {
      address: addressText,
      mapUrl: order.address?.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`,
    },
    equipment: stock.lines.map((l) => `${l.needed} × ${l.name}`),
    notes,
  });

  const reservedItems = await InventoryItem.reserveForOrder(components, order, req.user._id);
  await TechnicianProfile.updateOne({ user: technician._id }, { $inc: { activeJobs: 1 } });

  order.set({
    status: 'scheduled',
    'installation.technician': technician._id,
    'installation.appointment': appointment._id,
    'installation.scheduledAt': start,
    'installation.reservedItems': reservedItems,
  });
  order.statusHistory.push({
    status: 'scheduled',
    note: `Installation with ${technician.name}${stock.ok ? '' : ' (scheduled despite stock shortage)'}`,
    by: req.user._id,
  });
  await order.save();

  const emailData = { order, customer: order.customer, pkg: emailSystem(order, order.package), technician, appointment, reservedItems };
  runInBackground(notifyInstallationScheduled(emailData), 'installation_scheduled email');
  runInBackground(notifyTechnicianAssigned(emailData), 'technician_assigned email');

  res.json({ success: true, order, appointment, stockWarning: !stock.ok });
}
