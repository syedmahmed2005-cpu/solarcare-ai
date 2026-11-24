// Admin: technicians (create / edit / deactivate) and customers (list / detail).
import mongoose from 'mongoose';
import User from '../../models/User.js';
import TechnicianProfile from '../../models/TechnicianProfile.js';
import Appointment from '../../models/Appointment.js';
import Order from '../../models/Order.js';
import Quote from '../../models/Quote.js';
import { ApiError } from '../../utils/ApiError.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- Technicians ----------

async function technicianView(user) {
  const [profile, upcomingJobs] = await Promise.all([
    TechnicianProfile.findOne({ user: user._id }).lean(),
    Appointment.countDocuments({ technician: user._id, status: { $in: ['scheduled', 'en_route', 'in_progress'] }, scheduledAt: { $gte: new Date() } }),
  ]);
  return { ...user.toJSON(), profile, upcomingJobs };
}

// GET /api/admin/technicians
export async function listTechnicians(req, res) {
  const users = await User.find({ role: 'technician' }).sort({ isActive: -1, name: 1 });
  res.json({ success: true, technicians: await Promise.all(users.map(technicianView)) });
}

// POST /api/admin/technicians
export async function createTechnician(req, res) {
  const { name, email, phone, password, skills, serviceAreas, availability } = req.body;
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists', [{ field: 'email', message: 'This email is already used' }]);
  }
  const user = new User({ name, email, phone, role: 'technician' });
  await user.setPassword(password);
  await user.save();
  await TechnicianProfile.create({ user: user._id, skills, serviceAreas, availability });
  res.status(201).json({ success: true, technician: await technicianView(user) });
}

async function findTechnician(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Technician not found');
  const user = await User.findOne({ _id: id, role: 'technician' });
  if (!user) throw ApiError.notFound('Technician not found');
  return user;
}

// PATCH /api/admin/technicians/:id
export async function updateTechnician(req, res) {
  const user = await findTechnician(req.params.id);
  const { name, email, phone, isActive, skills, serviceAreas, availability } = req.body;

  if (email && email !== user.email && (await User.exists({ email }))) {
    throw ApiError.conflict('An account with this email already exists', [{ field: 'email', message: 'This email is already used' }]);
  }
  if (isActive === false) {
    const upcoming = await Appointment.countDocuments({ technician: user._id, status: { $in: ['scheduled', 'en_route', 'in_progress'] }, scheduledAt: { $gte: new Date() } });
    if (upcoming) {
      throw ApiError.conflict(`This technician has ${upcoming} upcoming job${upcoming > 1 ? 's' : ''}. Reassign them before deactivating.`);
    }
  }

  user.set(Object.fromEntries(Object.entries({ name, email, phone, isActive }).filter(([, v]) => v !== undefined)));
  await user.save();

  const profileUpdate = Object.fromEntries(Object.entries({ skills, serviceAreas, availability }).filter(([, v]) => v !== undefined));
  if (Object.keys(profileUpdate).length) {
    await TechnicianProfile.updateOne({ user: user._id }, { $set: profileUpdate, $setOnInsert: { user: user._id } }, { upsert: true });
  }
  res.json({ success: true, technician: await technicianView(user) });
}

// ---------- Customers ----------

// GET /api/admin/customers?q=
export async function listCustomers(req, res) {
  const filter = { role: 'customer' };
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const customers = await User.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const stats = await Order.aggregate([
    { $match: { customer: { $in: customers.map((c) => c._id) } } },
    {
      $group: {
        _id: '$customer',
        orders: { $sum: 1 },
        totalValue: { $sum: '$totalAmount' },
        paid: { $sum: { $cond: [{ $eq: ['$payment.status', 'verified'] }, '$advanceAmount', 0] } },
        lastOrderAt: { $max: '$createdAt' },
      },
    },
  ]);
  const byId = Object.fromEntries(stats.map((s) => [String(s._id), s]));
  res.json({
    success: true,
    customers: customers.map(({ passwordHash: _ignored, ...c }) => ({
      ...c,
      orders: byId[String(c._id)]?.orders || 0,
      totalValue: byId[String(c._id)]?.totalValue || 0,
      paid: byId[String(c._id)]?.paid || 0,
      lastOrderAt: byId[String(c._id)]?.lastOrderAt || null,
    })),
  });
}

// GET /api/admin/customers/:id
export async function getCustomer(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Customer not found');
  const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
  if (!customer) throw ApiError.notFound('Customer not found');

  const [orders, quotes] = await Promise.all([
    Order.find({ customer: customer._id }).sort({ createdAt: -1 }).populate('package', 'name capacityKw').lean(),
    Quote.find({ customer: customer._id }).sort({ createdAt: -1 }).populate('result.package', 'name capacityKw').populate('order', 'orderId').lean(),
  ]);

  // Every payment event across the customer's orders, newest first.
  const payments = orders
    .flatMap((o) => (o.paymentHistory || []).map((p) => ({ ...p, orderId: o.orderId, amount: o.advanceAmount })))
    .sort((a, b) => new Date(b.at) - new Date(a.at));

  res.json({ success: true, customer, orders, quotes, payments });
}
