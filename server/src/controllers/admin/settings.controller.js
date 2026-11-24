// Admin: business settings and package prices.
import mongoose from 'mongoose';
import Setting from '../../models/Setting.js';
import Package from '../../models/Package.js';
import { ApiError } from '../../utils/ApiError.js';
import { getSettings } from '../../services/settings.js';

const EDITABLE_KEYS = ['advancePaymentPercent', 'supportWhatsapp', 'adminWhatsapp', 'adminNotificationEmail', 'paymentAccounts'];

// GET /api/admin/settings
export async function getAdminSettings(req, res) {
  const [settings, packages] = await Promise.all([
    getSettings(EDITABLE_KEYS),
    Package.find().sort({ capacityKw: 1 }).select('name capacityKw systemType price active').lean(),
  ]);
  res.json({ success: true, settings, packages });
}

// PUT /api/admin/settings
export async function updateAdminSettings(req, res) {
  for (const key of EDITABLE_KEYS) {
    if (req.body[key] !== undefined) await Setting.setValue(key, req.body[key]);
  }
  res.json({ success: true, settings: await getSettings(EDITABLE_KEYS) });
}

// PATCH /api/admin/packages/:id  { price?, active? }
export async function updatePackage(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Package not found');
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw ApiError.notFound('Package not found');
  if (req.body.active === false && (await Package.countDocuments({ active: true, _id: { $ne: pkg._id } })) === 0) {
    throw ApiError.conflict('At least one package must stay active');
  }
  pkg.set(req.body);
  await pkg.save();
  res.json({ success: true, package: pkg });
}
