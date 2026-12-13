// Dashboard module controller: operational numbers and analytics for the admin,
// plus the customer's order and quote overview. Internal (n8n): the admin daily summary.
import Order from '../models/Order.js';
import { PAYMENT_EMAIL_ATTEMPTS } from '../services/paymentFlow.js';
import Quote from '../models/Quote.js';
import Ticket, { AWAITING_ACTION_STATUSES, OPEN_TICKET_STATUSES } from '../models/Ticket.js';
import InventoryItem from '../models/InventoryItem.js';
import Appointment from '../models/Appointment.js';
import Review from '../models/Review.js';
import Warranty from '../models/Warranty.js';
import KnowledgeDoc from '../models/KnowledgeDoc.js';
import Setting from '../models/Setting.js';
import { pkDateString } from '../utils/helpers.js';
import { config } from '../config/env.js';
import { staffNumbers } from '../services/events.js';
import { CATEGORY_LABELS } from '../services/tickets.js';
import { findOverdueTickets } from './tickets.controller.js';
import { findOverdueJobs } from './technicians.controller.js';
import { findLowStockItems } from './inventory.controller.js';
import { walletSummary } from '../services/wallet.js';

const PK_TIMEZONE = '+05:00';
const PAYMENT_ADMIN_FILTER = {
  $or: [
    { paymentReviews: { $elemMatch: { status: 'pending' } } },
    {
      'payment.status': 'submitted',
      $or: [{ 'payment.verification.attempts': { $gte: PAYMENT_EMAIL_ATTEMPTS } }, { 'payment.verification.outcome': { $exists: false } }],
    },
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
            advancesReceived: { $sum: { $ifNull: ['$payment.receivedAmount', { $cond: [{ $eq: ['$payment.status', 'verified'] }, { $ifNull: ['$payment.amount', '$advanceAmount'] }, 0] }] } },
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
  const wallet = walletSummary(orders);
  res.json({
    success: true,
    user: { id: req.user._id, name: req.user.name, role: req.user.role },
    stats: {
      orders: orders.length,
      awaitingPayment: orders.filter((o) => o.status === 'pending' && ['not_submitted', 'partially_paid', 'rejected'].includes(o.payment?.status)).length,
      walletBalance: wallet.totalRemaining,
      advanceRemaining: wallet.advanceRemaining,
      savedQuotes,
    },
    latestOrder: orders[0] || null,
  });
}

// =====================================================================
// Internal (n8n): admin daily summary
// =====================================================================

// Setting key that remembers the last day whose summary was sent (internal, not on the Settings page).
const SUMMARY_SENT_KEY = 'lastDailySummaryDate';

// The day's numbers for the admin: orders and revenue, payments, jobs done, tickets, overdue
// items, low stock and today's average rating. `date` is a Pakistan day "YYYY-MM-DD".
export async function buildDailySummary(date) {
  const start = new Date(`${date}T00:00:00${PK_TIMEZONE}`);
  const end = new Date(start.getTime() + 86400000);
  const inDay = { $gte: start, $lt: end };
  const base = config.clientUrl;
  // "Now" for overdue counts: the end of a past day, or the current time for today.
  const now = new Date(Math.min(Date.now(), end.getTime()));

  const [ordersRaw, verifiedRaw, pendingPayments, pendingReview, jobsRaw, newTickets, openTickets, safetyOpen, overdueTickets, overdueJobs, lowStock, ratingRaw] =
    await Promise.all([
      Order.aggregate([{ $match: { createdAt: inDay, status: { $ne: 'cancelled' } } }, { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$totalAmount' } } }]),
      Order.aggregate([
        { $match: { 'payment.verifiedAt': inDay, 'payment.status': { $in: ['verified', 'partially_paid'] } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: { $ifNull: ['$payment.receivedAmount', { $ifNull: ['$payment.amount', '$advanceAmount'] }] } } } },
      ]),
      Order.countDocuments({ 'payment.status': 'submitted' }),
      Order.countDocuments(PAYMENT_ADMIN_FILTER),
      Appointment.aggregate([{ $match: { status: 'completed', completedAt: inDay } }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
      Ticket.countDocuments({ createdAt: inDay }),
      Ticket.countDocuments({ status: { $in: OPEN_TICKET_STATUSES } }),
      Ticket.find({ status: { $in: OPEN_TICKET_STATUSES }, safetyRelated: true }, 'ticketId category status').sort({ createdAt: 1 }).lean(),
      findOverdueTickets(now).then((r) => r.tickets.length),
      findOverdueJobs(now).then((jobs) => jobs.length),
      findLowStockItems().then((items) => items.length),
      Review.aggregate([{ $match: { createdAt: inDay } }, { $group: { _id: null, average: { $avg: '$stars' }, count: { $sum: 1 } } }]),
    ]);
  const jobs = Object.fromEntries(jobsRaw.map((j) => [j._id, j.count]));

  return {
    date,
    dateText: new Date(`${date}T12:00:00${PK_TIMEZONE}`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }),
    orders: { count: ordersRaw[0]?.count || 0, value: ordersRaw[0]?.value || 0 },
    revenue: { paymentsVerified: verifiedRaw[0]?.count || 0, amount: verifiedRaw[0]?.amount || 0 },
    payments: { pending: pendingPayments, needReview: pendingReview },
    jobs: { installationsCompleted: jobs.installation || 0, visitsDone: jobs.service || 0 },
    tickets: {
      new: newTickets,
      open: openTickets,
      safetyOpen: safetyOpen.map((t) => ({ ticketId: t.ticketId, category: CATEGORY_LABELS[t.category], status: t.status, link: `${base}/admin/tickets/${t.ticketId}` })),
    },
    overdue: { tickets: overdueTickets, visits: overdueJobs },
    lowStockItems: lowStock,
    rating: { average: ratingRaw[0] ? Math.round(ratingRaw[0].average * 10) / 10 : null, count: ratingRaw[0]?.count || 0 },
    dashboardLink: `${base}/admin`,
  };
}

// GET /api/internal/reports/daily-summary?date=YYYY-MM-DD — the day's summary (default today, Pakistan
// time), whether it was already sent, and the admin WhatsApp recipient.
export async function getDailySummary(req, res) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : pkDateString();
  const [summary, sent, { admin }] = await Promise.all([buildDailySummary(date), Setting.findOne({ key: SUMMARY_SENT_KEY }).lean(), staffNumbers()]);
  res.json({ success: true, alreadySent: sent?.value === date, admin, summary });
}

// POST /api/internal/reports/daily-summary/sent { date } — n8n marks the day's summary as sent
// before sending; alreadySent is true when another run sent it, so it goes only once per day.
export async function markDailySummarySent(req, res) {
  const { date } = req.body;
  try {
    const updated = await Setting.findOneAndUpdate(
      { key: SUMMARY_SENT_KEY, value: { $ne: date } },
      { $set: { value: date, description: 'Internal: last day whose admin daily summary n8n sent' } },
      { upsert: true, returnDocument: 'after' },
    );
    res.json({ success: true, date, alreadySent: !updated });
  } catch (err) {
    // The upsert hits the unique key when the stored value already equals this date.
    if (err.code === 11000) return res.json({ success: true, date, alreadySent: true });
    throw err;
  }
}
