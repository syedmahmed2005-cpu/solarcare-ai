// Warranties module controller (customer interface): the customer's warranties with equipment,
// start and end dates, days left and status, and one warranty for the printable page.
// Warranties are created automatically when an installation is completed (Warranty.activateForOrder).
import mongoose from 'mongoose';
import Warranty from '../models/Warranty.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex } from '../utils/helpers.js';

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
