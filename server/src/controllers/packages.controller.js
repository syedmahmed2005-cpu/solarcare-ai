// Packages module controller: solar packages shown on the public site (list / detail)
// and price / visibility changes made by the admin on the Settings page.
import mongoose from 'mongoose';
import Package from '../models/Package.js';
import { ApiError } from '../utils/ApiError.js';

// GET /api/packages — active packages, smallest first (public).
export async function listPackages(req, res) {
  const packages = await Package.find({ active: true }).sort({ capacityKw: 1 }).lean();
  res.json({ success: true, packages });
}

// GET /api/packages/:id — one active package (public).
export async function getPackage(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Package not found');
  const pkg = await Package.findOne({ _id: req.params.id, active: true }).lean();
  if (!pkg) throw ApiError.notFound('Package not found');
  res.json({ success: true, package: pkg });
}

// PATCH /api/admin/packages/:id — changes the price or hides/shows a package (admin).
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
