// Warranties module controller (customer interface): the customer's warranties with equipment,
// start and end dates, days left and status, and one warranty for the printable page.
// Warranties are created automatically when an installation is completed (Warranty.activateForOrder).
// Internal (n8n): warranty-expiry and preventive-maintenance reminders due, and marking them sent.
import mongoose from 'mongoose';
import Warranty from '../models/Warranty.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex, requestNow } from '../utils/helpers.js';
import { config } from '../config/env.js';

const DAY_MS = 86400000;

// Whole days from now until `date` (0 when it has passed).
const daysLeft = (date, now) => Math.max(0, Math.ceil((new Date(date) - now) / DAY_MS));

// Adds days left and the current status to a warranty and each equipment line.
function warrantyView(w) {
  const now = new Date();
  const status = w.status === 'void' ? 'void' : new Date(w.endDate) > now ? 'active' : 'expired';
  return {
    ...w,
    status,
    daysLeft: status === 'active' ? daysLeft(w.endDate, now) : 0,
    equipment: (w.equipment || []).map((e) => ({
      ...e,
      status: status !== 'void' && new Date(e.endDate) > now ? 'active' : 'expired',
      daysLeft: daysLeft(e.endDate, now),
    })),
  };
}

const ORDER_FIELDS = 'orderId system package address installation.completedAt installation.receiptNo installation.technician';

// GET /api/customer/warranties — all the customer's warranties, newest first.
export async function listMyWarranties(req, res) {
  const warranties = await Warranty.find({ customer: req.user._id })
    .sort({ startDate: -1 })
    .populate({ path: 'order', select: ORDER_FIELDS, populate: { path: 'package', select: 'name capacityKw' } })
    .lean();
  res.json({ success: true, warranties: warranties.map(warrantyView) });
}

// GET /api/customer/warranties/:id — one warranty with the customer and installer (printable page).
export async function getMyWarranty(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Warranty not found');
  const warranty = await Warranty.findOne({ _id: req.params.id, customer: req.user._id })
    .populate({
      path: 'order',
      select: ORDER_FIELDS,
      populate: [
        { path: 'package', select: 'name capacityKw' },
        { path: 'installation.technician', select: 'name' },
      ],
    })
    .populate('customer', 'name email phone')
    .lean();
  if (!warranty) throw ApiError.notFound('Warranty not found');
  res.json({ success: true, warranty: warrantyView(warranty) });
}

// GET /api/admin/warranties?status=&q= — searchable warranty register with expiry counts.
export async function listWarranties(req, res) {
  const now = new Date();
  const expiringAt = new Date(now.getTime() + 90 * DAY_MS);
  const { status, q } = req.query;
  const filter = {};

  if (status === 'active') Object.assign(filter, { status: { $ne: 'void' }, endDate: { $gt: now } });
  if (status === 'expiring') Object.assign(filter, { status: { $ne: 'void' }, endDate: { $gt: now, $lte: expiringAt } });
  if (status === 'expired') Object.assign(filter, { status: { $ne: 'void' }, endDate: { $lte: now } });
  if (status === 'void') filter.status = 'void';

  if (q && String(q).trim()) {
    const search = new RegExp(escapeRegex(String(q).trim()), 'i');
    const [customers, orders] = await Promise.all([
      User.find({ role: 'customer', $or: [{ name: search }, { email: search }, { phone: search }] }, '_id').lean(),
      Order.find({ orderId: search }, '_id').lean(),
    ]);
    filter.$or = [
      { customer: { $in: customers.map((customer) => customer._id) } },
      { order: { $in: orders.map((order) => order._id) } },
      { 'equipment.item': search },
      { 'equipment.model': search },
    ];
  }

  const activeFilter = { status: { $ne: 'void' }, endDate: { $gt: now } };
  const [warranties, total, active, expiring, expired, voidCount] = await Promise.all([
    Warranty.find(filter)
      .sort({ startDate: -1 })
      .limit(200)
      .populate({ path: 'order', select: ORDER_FIELDS, populate: { path: 'package', select: 'name capacityKw' } })
      .populate('customer', 'name email phone')
      .lean(),
    Warranty.countDocuments(),
    Warranty.countDocuments(activeFilter),
    Warranty.countDocuments({ ...activeFilter, endDate: { $gt: now, $lte: expiringAt } }),
    Warranty.countDocuments({ status: { $ne: 'void' }, endDate: { $lte: now } }),
    Warranty.countDocuments({ status: 'void' }),
  ]);

  res.json({
    success: true,
    warranties: warranties.map(warrantyView),
    total,
    counts: { active, expiring, expired, void: voidCount },
    expiringWithinDays: 90,
  });
}

// =====================================================================
// Internal (n8n): warranty-expiry and preventive-maintenance reminders
// =====================================================================

// Expiry reminders go 30 days and 7 days before a part's warranty ends; maintenance every 6 months.
const EXPIRY_WINDOWS = [30, 7];
const MAINTENANCE_EVERY_MONTHS = 6;

// Whole months from `start` to `now` (a month counts once its day of the month is reached).
function monthsBetween(start, now) {
  const a = new Date(start);
  return (now.getUTCFullYear() - a.getUTCFullYear()) * 12 + (now.getUTCMonth() - a.getUTCMonth()) - (now.getUTCDate() < a.getUTCDate() ? 1 : 0);
}

// The expiry window (30 or 7) a part is in now, or null: 30 = 8-30 days left, 7 = 0-7 days left.
function expiryWindow(endDate, now) {
  const left = Math.ceil((new Date(endDate) - now) / DAY_MS);
  if (left < 0 || left > EXPIRY_WINDOWS[0]) return null;
  return left <= EXPIRY_WINDOWS[1] ? 7 : 30;
}

const pkDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });

// Every reminder due now for these warranties: one per warranty and kind, with the keys to mark.
function dueWarrantyReminders(warranties, now) {
  const base = config.clientUrls[0] || 'http://localhost:5173';
  const due = [];
  for (const w of warranties) {
    if (!w.customer || w.status === 'void') continue;
    const sent = new Set(w.remindersSent || []);
    const common = {
      warrantyId: w._id,
      orderId: w.order?.orderId || '',
      customer: { name: w.customer.name, phone: w.customer.phone || null, email: w.customer.email },
      installedOn: pkDate(w.startDate),
    };

    // Parts whose warranty ends within 30 or 7 days (grouped by window).
    for (const window of EXPIRY_WINDOWS) {
      const lines = (w.equipment || []).filter((e) => expiryWindow(e.endDate, now) === window && !sent.has(`expiry:${e._id}:${window}`));
      if (!lines.length) continue;
      due.push({
        ...common,
        kind: 'warranty_expiry',
        window,
        keys: lines.map((e) => `expiry:${e._id}:${window}`),
        parts: lines.map((e) => ({ item: e.item, model: e.model || '', endDate: pkDate(e.endDate), daysLeft: Math.ceil((new Date(e.endDate) - now) / DAY_MS) })),
        link: `${base}/customer/warranty`,
      });
    }

    // Preventive maintenance: every 6 months after installation (only the latest one, once).
    const number = Math.floor(monthsBetween(w.startDate, now) / MAINTENANCE_EVERY_MONTHS);
    if (number >= 1 && !sent.has(`maintenance:${number}`)) {
      due.push({
        ...common,
        kind: 'maintenance',
        number,
        monthsSinceInstallation: number * MAINTENANCE_EVERY_MONTHS,
        keys: [`maintenance:${number}`],
        link: `${base}/customer/tickets/new?order=${encodeURIComponent(common.orderId)}&topic=maintenance`,
      });
    }
  }
  return due;
}

// Warranties (with customer and order) that reminders can be about.
function reminderWarranties(filter = {}) {
  return Warranty.find({ status: { $ne: 'void' }, ...filter }).populate('customer', 'name phone email').populate('order', 'orderId').lean();
}

// GET /api/internal/warranties/reminders-due?now=ISO — warranty-expiry (30 / 7 days) and
// preventive-maintenance (every 6 months) reminders that were not sent yet.
export async function listWarrantyRemindersDue(req, res) {
  const now = requestNow(req);
  const reminders = dueWarrantyReminders(await reminderWarranties(), now);
  res.json({ success: true, now, count: reminders.length, reminders });
}

// POST /api/internal/warranties/reminders/sent { items: [{ warrantyId, keys }] } — n8n marks reminders
// as sent before sending; an item is returned (and may be sent) only if none of its keys was sent yet.
export async function markWarrantyRemindersSent(req, res) {
  const marked = [];
  for (const { warrantyId, keys } of req.body.items) {
    const result = await Warranty.updateOne({ _id: warrantyId, remindersSent: { $nin: keys } }, { $addToSet: { remindersSent: { $each: keys } } });
    if (result.modifiedCount) marked.push({ warrantyId, keys });
  }
  res.json({ success: true, count: marked.length, marked });
}

// One warranty with the given reminder keys, for the email (parts come from the keys).
export async function warrantyReminderForEmail(warrantyId, keys = []) {
  const [w] = await reminderWarranties({ _id: warrantyId });
  if (!w) return null;
  const base = config.clientUrls[0] || 'http://localhost:5173';
  const common = { warrantyId: w._id, orderId: w.order?.orderId || '', customer: w.customer, installedOn: pkDate(w.startDate) };
  const maintenance = keys.find((k) => k.startsWith('maintenance:'));
  if (maintenance) {
    const number = Number(maintenance.split(':')[1]) || 1;
    return { ...common, kind: 'maintenance', number, monthsSinceInstallation: number * MAINTENANCE_EVERY_MONTHS, link: `${base}/customer/tickets/new?order=${encodeURIComponent(common.orderId)}&topic=maintenance` };
  }
  const window = Number(keys[0]?.split(':')[2]) || 30;
  const ids = new Set(keys.map((k) => k.split(':')[1]));
  const parts = (w.equipment || []).filter((e) => ids.has(String(e._id))).map((e) => ({ item: e.item, model: e.model || '', endDate: pkDate(e.endDate) }));
  return parts.length ? { ...common, kind: 'warranty_expiry', window, parts, link: `${base}/customer/warranty` } : null;
}
