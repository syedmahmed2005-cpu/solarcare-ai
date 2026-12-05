// Dashboard module controller: operational numbers and analytics for the admin,
// plus the customer's order and quote overview.
import Order from '../models/Order.js';
import Quote from '../models/Quote.js';
import Ticket, { AWAITING_ACTION_STATUSES, OPEN_TICKET_STATUSES } from '../models/Ticket.js';
import InventoryItem from '../models/InventoryItem.js';
import Appointment from '../models/Appointment.js';
import Review from '../models/Review.js';
import Warranty from '../models/Warranty.js';
import KnowledgeDoc from '../models/KnowledgeDoc.js';
import { pkDateString } from '../utils/helpers.js';

const PK_TIMEZONE = '+05:00';
const PAYMENT_ADMIN_FILTER = {
  'payment.status': 'submitted',
  $or: [
    { 'payment.verification.attempts': { $gte: 3 } },
    { 'payment.verification.outcome': { $in: ['ambiguous', 'amount_mismatch', 'not_configured'] } },
    { 'payment.verification.outcome': { $exists: false } },
  ],
};

// GET /api/admin/navigation-counts — lightweight actionable badges for the admin sidebar.
export async function adminNavigationCounts(req, res) {
  const now = new Date();
  const expiringBy = new Date(now);
  expiringBy.setDate(expiringBy.getDate() + 90);

  const [quotations, payments, scheduling, inventory, tickets, warranties, knowledgeBase] = await Promise.all([
    Quote.countDocuments({ status: 'saved' }),
    Order.countDocuments(PAYMENT_ADMIN_FILTER),
    Order.countDocuments({ status: 'payment_verified' }),
    InventoryItem.countDocuments({
      $expr: {
        $lte: [
          { $subtract: [{ $ifNull: ['$quantity', 0] }, { $ifNull: ['$reserved', 0] }] },
          { $ifNull: ['$lowStockThreshold', 0] },
        ],
      },
    }),
    Ticket.countDocuments({ status: { $in: AWAITING_ACTION_STATUSES } }),
    Warranty.countDocuments({ status: 'active', endDate: { $gte: now, $lte: expiringBy } }),
    KnowledgeDoc.countDocuments({ status: 'failed' }),
  ]);

  res.json({ success: true, counts: { quotations, payments, scheduling, inventory, tickets, warranties, knowledgeBase } });
}

// Last `count` calendar months in Pakistan time, oldest first.
function recentMonths(count) {
  const pkNow = new Date(Date.now() + 5 * 3600000);
  const year = pkNow.getUTCFullYear();
  const month = pkNow.getUTCMonth();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - (count - 1 - index), 1));
    return {
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
    };
  });
}

// Last `count` Pakistan calendar days, oldest first.
function recentDays(count) {
  return Array.from({ length: count }, (_, index) => {
    const key = pkDateString(index - count + 1);
    return {
      key,
      label: new Date(`${key}T00:00:00+05:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }),
    };
  });
}

// GET /api/admin/dashboard — today's orders, work waiting for the admin, low stock, upcoming jobs.
export async function adminDashboard(req, res) {
  const startOfToday = new Date(`${pkDateString(0)}T00:00:00+05:00`);
  const months = recentMonths(6);
  const days = recentDays(14);
  const analyticsStart = new Date(`${months[0].key}-01T00:00:00+05:00`);
  const dailyStart = new Date(`${days[0].key}T00:00:00+05:00`);

  const [
    todaysOrders,
    pendingVerifications,
    awaitingScheduling,
    scheduledInstallations,
    openTickets,
    items,
    recentProofs,
    upcoming,
    monthlyRaw,
    dailyRaw,
    ticketStatusRaw,
    resolutionRaw,
    workloadAppointments,
    satisfactionRaw,
    sentimentRaw,
    starsRaw,
  ] =
    await Promise.all([
      Order.countDocuments({ createdAt: { $gte: startOfToday } }),
      Order.countDocuments(PAYMENT_ADMIN_FILTER),
      Order.countDocuments({ status: 'payment_verified' }),
      Order.countDocuments({ status: 'scheduled' }),
      Ticket.countDocuments({ status: { $in: OPEN_TICKET_STATUSES } }),
      InventoryItem.find().lean(),
      Order.find(PAYMENT_ADMIN_FILTER).sort({ 'payment.submittedAt': 1 }).limit(5).populate('customer', 'name').populate('package', 'name').lean(),
      Appointment.find({ status: { $in: ['scheduled', 'en_route'] }, scheduledAt: { $gte: new Date() } })
        .sort({ scheduledAt: 1 })
        .limit(5)
        .populate('technician', 'name')
        .populate('customer', 'name')
        .populate('order', 'orderId address')
        .lean(),
      Order.aggregate([
        { $match: { createdAt: { $gte: analyticsStart }, status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: PK_TIMEZONE } },
            orders: { $sum: 1 },
            orderValue: { $sum: '$totalAmount' },
            advancesReceived: { $sum: { $cond: [{ $eq: ['$payment.status', 'verified'] }, { $ifNull: ['$payment.amount', '$advanceAmount'] }, 0] } },
          },
        },
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: dailyStart }, status: { $ne: 'cancelled' } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: PK_TIMEZONE } }, orders: { $sum: 1 } } },
      ]),
      Ticket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Ticket.aggregate([
        { $match: { resolvedAt: { $type: 'date' } } },
        { $group: { _id: null, resolved: { $sum: 1 }, averageMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } },
      ]),
      Appointment.find({ status: { $in: ['scheduled', 'en_route', 'in_progress'] } }).populate('technician', 'name').lean(),
      Review.aggregate([{ $group: { _id: null, average: { $avg: '$stars' }, total: { $sum: 1 } } }]),
      Review.aggregate([{ $group: { _id: '$sentiment', count: { $sum: 1 } } }]),
      Review.aggregate([{ $group: { _id: '$stars', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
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

  const monthlyByKey = Object.fromEntries(monthlyRaw.map((row) => [row._id, row]));
  const monthlySales = months.map(({ key, label }) => ({
    month: label,
    orders: monthlyByKey[key]?.orders || 0,
    orderValue: monthlyByKey[key]?.orderValue || 0,
    advancesReceived: monthlyByKey[key]?.advancesReceived || 0,
  }));
  const dailyByKey = Object.fromEntries(dailyRaw.map((row) => [row._id, row.orders]));
  const dailyOrders = days.map(({ key, label }) => ({ date: label, orders: dailyByKey[key] || 0 }));

  const ticketStatuses = Object.fromEntries(ticketStatusRaw.map((row) => [row._id, row.count]));
  const ticketResolution = {
    statuses: ['open', 'in_review', 'visit_scheduled', 'resolved', 'closed'].map((status) => ({ status, count: ticketStatuses[status] || 0 })),
    resolved: resolutionRaw[0]?.resolved || 0,
    averageHours: resolutionRaw[0]?.averageMs ? Math.round((resolutionRaw[0].averageMs / 3600000) * 10) / 10 : 0,
  };

  const workloadById = {};
  for (const appointment of workloadAppointments) {
    if (!appointment.technician) continue;
    const id = String(appointment.technician._id);
    workloadById[id] ||= { technician: appointment.technician.name, installations: 0, serviceVisits: 0, total: 0 };
    if (appointment.type === 'service') workloadById[id].serviceVisits += 1;
    else workloadById[id].installations += 1;
    workloadById[id].total += 1;
  }
  const technicianWorkload = Object.values(workloadById).sort((a, b) => b.total - a.total);

  const sentiment = Object.fromEntries(sentimentRaw.map((row) => [row._id || 'unclassified', row.count]));
  const starCounts = Object.fromEntries(starsRaw.map((row) => [row._id, row.count]));
  const satisfaction = {
    average: Math.round((satisfactionRaw[0]?.average || 0) * 10) / 10,
    total: satisfactionRaw[0]?.total || 0,
    sentiment: {
      positive: sentiment.positive || 0,
      neutral: sentiment.neutral || 0,
      negative: sentiment.negative || 0,
    },
    stars: [1, 2, 3, 4, 5].map((stars) => ({ stars: `${stars}★`, count: starCounts[stars] || 0 })),
  };

  res.json({
    success: true,
    stats: { todaysOrders, pendingVerifications, awaitingScheduling, scheduledInstallations, openTickets, lowStockItems: lowStock.length },
    lowStock,
    recentProofs,
    upcoming,
    analytics: { monthlySales, dailyOrders, ticketResolution, technicianWorkload, satisfaction },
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
