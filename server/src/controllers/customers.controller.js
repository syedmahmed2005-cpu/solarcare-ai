// Customers module controller (admin interface): customer list with order totals,
// and one customer's details with orders, quotes and payment history.
import mongoose from 'mongoose';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Quote from '../models/Quote.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex } from '../utils/helpers.js';

// GET /api/admin/customers?q= — customers with number of orders, order value and advance received.
export async function listCustomers(req, res) {
  const filter = { role: 'customer' };
  if (req.query.q && String(req.query.q).trim()) {
    const search = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ name: search }, { email: search }, { phone: search }];
  }
  const customers = await User.find(filter).sort({ createdAt: -1 }).limit(200).lean();

  const totals = await Order.aggregate([
    { $match: { customer: { $in: customers.map((c) => c._id) } } },
    {
      $group: {
        _id: '$customer',
        orders: { $sum: 1 },
        totalValue: { $sum: '$totalAmount' },
        paid: { $sum: { $ifNull: ['$payment.receivedAmount', { $cond: [{ $eq: ['$payment.status', 'verified'] }, { $ifNull: ['$payment.amount', '$advanceAmount'] }, 0] }] } },
        lastOrderAt: { $max: '$createdAt' },
      },
    },
  ]);
  const totalsById = Object.fromEntries(totals.map((t) => [String(t._id), t]));

  res.json({
    success: true,
    customers: customers.map(({ passwordHash: _hidden, ...customer }) => {
      const t = totalsById[String(customer._id)] || {};
      return { ...customer, orders: t.orders || 0, totalValue: t.totalValue || 0, paid: t.paid || 0, lastOrderAt: t.lastOrderAt || null };
    }),
  });
}

// GET /api/admin/customers/:id — one customer with orders, quotes and every payment event.
export async function getCustomer(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Customer not found');
  const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
  if (!customer) throw ApiError.notFound('Customer not found');

  const [orders, quotes] = await Promise.all([
    Order.find({ customer: customer._id }).sort({ createdAt: -1 }).populate('package', 'name capacityKw').lean(),
    Quote.find({ customer: customer._id }).sort({ createdAt: -1 }).populate('result.package', 'name capacityKw').populate('result.options.package', 'name capacityKw').populate('order', 'orderId').lean(),
  ]);

  const payments = orders
    .flatMap((o) => (o.paymentHistory || []).map((p) => ({ ...p, orderId: o.orderId, amount: p.amount ?? o.payment?.amount ?? o.advanceAmount })))
    .sort((a, b) => new Date(b.at) - new Date(a.at));

  res.json({ success: true, customer, orders, quotes, payments });
}
