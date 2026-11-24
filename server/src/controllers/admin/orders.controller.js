// Admin: dashboard numbers, orders, payment verification and installation scheduling.
import Order, { ORDER_STATUSES } from '../../models/Order.js';
import Ticket from '../../models/Ticket.js';
import InventoryItem from '../../models/InventoryItem.js';
import Appointment from '../../models/Appointment.js';
import User from '../../models/User.js';
import TechnicianProfile from '../../models/TechnicianProfile.js';
import { ApiError } from '../../utils/ApiError.js';
import { pkDateString } from '../../utils/dates.js';
import { checkStock, reserveStock } from '../../services/inventory.js';
import { suggestTechnicians, checkSlotFree, INSTALLATION_HOURS } from '../../services/scheduling.js';
import {
  notifyPaymentVerified, notifyPaymentRejected, notifyInstallationScheduled, notifyTechnicianAssigned,
} from '../../services/notify.js';

const CUSTOMER_FIELDS = 'name email phone address';
const PACKAGE_FIELDS = 'name capacityKw systemType price panels inverter battery warrantyYears components';
const background = (promise, label) => promise.catch((err) => console.error(`[notify] ${label}:`, err.message));
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findOrder(orderIdParam) {
  const orderId = String(orderIdParam || '').toUpperCase();
  if (!/^SC-\d{4}-\d{4,}$/.test(orderId)) throw ApiError.notFound('Order not found');
  const order = await Order.findOne({ orderId }).populate('customer', CUSTOMER_FIELDS).populate('package', PACKAGE_FIELDS);
  if (!order) throw ApiError.notFound('Order not found');
  return order;
}

// ---------- Dashboard ----------

// GET /api/admin/dashboard
export async function dashboard(req, res) {
  const todayStart = new Date(`${pkDateString(0)}T00:00:00+05:00`);
  const now = new Date();

  const [todaysOrders, pendingVerifications, awaitingScheduling, scheduledInstallations, openTickets, inventory, recentProofs, upcoming] =
    await Promise.all([
      Order.countDocuments({ createdAt: { $gte: todayStart } }),
      Order.countDocuments({ 'payment.status': 'submitted' }),
      Order.countDocuments({ status: 'payment_verified' }),
      Order.countDocuments({ status: 'scheduled' }),
      Ticket.countDocuments({ status: { $in: ['open', 'in_progress', 'escalated', 'scheduled'] } }),
      InventoryItem.find().lean(),
      Order.find({ 'payment.status': 'submitted' })
        .sort({ 'payment.submittedAt': 1 })
        .limit(5)
        .populate('customer', 'name')
        .populate('package', 'name')
        .lean(),
      Appointment.find({ status: { $in: ['scheduled', 'en_route'] }, scheduledAt: { $gte: now } })
        .sort({ scheduledAt: 1 })
        .limit(5)
        .populate('technician', 'name')
        .populate('customer', 'name')
        .populate('order', 'orderId address')
        .lean(),
    ]);

  const lowStock = inventory
    .map((i) => ({ _id: i._id, name: i.name, sku: i.sku, unit: i.unit, quantity: i.quantity, reserved: i.reserved || 0, available: i.quantity - (i.reserved || 0), lowStockThreshold: i.lowStockThreshold }))
    .filter((i) => i.available <= i.lowStockThreshold)
    .sort((a, b) => a.available - a.lowStockThreshold - (b.available - b.lowStockThreshold));

  res.json({
    success: true,
    stats: { todaysOrders, pendingVerifications, awaitingScheduling, scheduledInstallations, openTickets, lowStockItems: lowStock.length },
    lowStock,
    recentProofs,
    upcoming,
  });
}

// ---------- Orders ----------

// GET /api/admin/orders?status=&payment=&q=
export async function listOrders(req, res) {
  const { status, payment, q } = req.query;
  const filter = {};
  if (status && ORDER_STATUSES.includes(status)) filter.status = status;
  if (payment && ['not_submitted', 'submitted', 'verified', 'rejected'].includes(payment)) filter['payment.status'] = payment;

  if (q && String(q).trim()) {
    const rx = new RegExp(escapeRegex(String(q).trim()), 'i');
    const customers = await User.find({ role: 'customer', $or: [{ name: rx }, { email: rx }, { phone: rx }] }, '_id').lean();
    filter.$or = [{ orderId: rx }, { customer: { $in: customers.map((c) => c._id) } }];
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

// GET /api/admin/orders/:orderId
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
  const stock = await checkStock(order.package?.components || []);
  res.json({ success: true, order, stock });
}

// ---------- Payment verification ----------

function requireSubmittedProof(order) {
  if (order.payment?.status !== 'submitted') {
    throw ApiError.conflict(
      order.payment?.status === 'verified' ? 'This payment has already been verified' : 'There is no payment proof waiting for verification',
    );
  }
}

// POST /api/admin/orders/:orderId/payment/approve
export async function approvePayment(req, res) {
  const order = await findOrder(req.params.orderId);
  requireSubmittedProof(order);

  const now = new Date();
  order.set({
    'payment.status': 'verified',
    'payment.verifiedBy': req.user._id,
    'payment.verifiedAt': now,
    'payment.rejectReason': undefined,
    'payment.receiptNo': `RC-${order.orderId.slice(3)}`,
    status: 'payment_verified',
  });
  order.paymentHistory.push({ action: 'verified', reference: order.payment.reference, proofUrl: order.payment.proofUrl, by: req.user._id, at: now });
  order.statusHistory.push({ status: 'payment_verified', note: `Advance verified (ref ${order.payment.reference})`, by: req.user._id, at: now });
  await order.save();

  background(notifyPaymentVerified({ order, customer: order.customer, pkg: order.package }), 'payment_verified');
  res.json({ success: true, order });
}

// POST /api/admin/orders/:orderId/payment/reject  { reason }
export async function rejectPayment(req, res) {
  const order = await findOrder(req.params.orderId);
  requireSubmittedProof(order);

  const now = new Date();
  order.set({ 'payment.status': 'rejected', 'payment.rejectReason': req.body.reason, 'payment.rejectedAt': now });
  order.paymentHistory.push({ action: 'rejected', reference: order.payment.reference, proofUrl: order.payment.proofUrl, note: req.body.reason, by: req.user._id, at: now });
  await order.save();

  background(notifyPaymentRejected({ order, customer: order.customer, pkg: order.package }), 'payment_rejected');
  res.json({ success: true, order });
}

// ---------- Scheduling ----------

// GET /api/admin/orders/:orderId/schedule-suggestions
export async function scheduleSuggestions(req, res) {
  const order = await findOrder(req.params.orderId);
  if (order.status !== 'payment_verified') throw ApiError.conflict('Only orders with a verified payment can be scheduled');
  const [stock, suggestions] = await Promise.all([checkStock(order.package.components || []), suggestTechnicians(order, order.package)]);
  res.json({ success: true, stock, suggestions, durationHours: INSTALLATION_HOURS });
}

// POST /api/admin/orders/:orderId/schedule  { technicianId, scheduledAt, allowShortage }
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
  const components = order.package.components || [];
  const stock = await checkStock(components);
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

  const reservedItems = await reserveStock(components, { order, by: req.user._id });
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

  const ctx = { order, customer: order.customer, pkg: order.package, technician, appointment, reservedItems };
  background(notifyInstallationScheduled(ctx), 'installation_scheduled');
  background(notifyTechnicianAssigned(ctx), 'technician_assigned');

  res.json({ success: true, order, appointment, stockWarning: !stock.ok });
}
