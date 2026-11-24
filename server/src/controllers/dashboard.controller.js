// Dashboard module controller: the numbers on the admin dashboard and on the
// customer overview page. (Charts are added on Day 3.)
import Order from '../models/Order.js';
import Quote from '../models/Quote.js';
import Ticket from '../models/Ticket.js';
import InventoryItem from '../models/InventoryItem.js';
import Appointment from '../models/Appointment.js';
import { pkDateString } from '../utils/helpers.js';

// GET /api/admin/dashboard — today's orders, work waiting for the admin, low stock, upcoming jobs.
export async function adminDashboard(req, res) {
  const startOfToday = new Date(`${pkDateString(0)}T00:00:00+05:00`);

  const [todaysOrders, pendingVerifications, awaitingScheduling, scheduledInstallations, openTickets, items, recentProofs, upcoming] =
    await Promise.all([
      Order.countDocuments({ createdAt: { $gte: startOfToday } }),
      Order.countDocuments({ 'payment.status': 'submitted' }),
      Order.countDocuments({ status: 'payment_verified' }),
      Order.countDocuments({ status: 'scheduled' }),
      Ticket.countDocuments({ status: { $in: ['open', 'in_progress', 'escalated', 'scheduled'] } }),
      InventoryItem.find().lean(),
      Order.find({ 'payment.status': 'submitted' }).sort({ 'payment.submittedAt': 1 }).limit(5).populate('customer', 'name').populate('package', 'name').lean(),
      Appointment.find({ status: { $in: ['scheduled', 'en_route'] }, scheduledAt: { $gte: new Date() } })
        .sort({ scheduledAt: 1 })
        .limit(5)
        .populate('technician', 'name')
        .populate('customer', 'name')
        .populate('order', 'orderId address')
        .lean(),
    ]);

  // Items whose available stock (on hand minus reserved) is at or below the alert level.
  const lowStock = items
    .map((i) => ({
      _id: i._id,
      name: i.name,
      sku: i.sku,
      unit: i.unit,
      quantity: i.quantity,
      reserved: i.reserved || 0,
      available: i.quantity - (i.reserved || 0),
      lowStockThreshold: i.lowStockThreshold,
    }))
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

// GET /api/customer — customer overview: order counts and the latest order.
export async function customerOverview(req, res) {
  const [orders, savedQuotes] = await Promise.all([
    Order.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('package', 'name capacityKw').lean(),
    Quote.countDocuments({ customer: req.user._id, status: 'saved' }),
  ]);
  res.json({
    success: true,
    user: { id: req.user._id, name: req.user.name, role: req.user.role },
    stats: {
      orders: orders.length,
      awaitingPayment: orders.filter((o) => o.status === 'pending' && ['not_submitted', 'rejected'].includes(o.payment?.status)).length,
      savedQuotes,
    },
    latestOrder: orders[0] || null,
  });
}
