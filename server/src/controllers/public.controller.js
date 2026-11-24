// Endpoints anyone can call: packages, public settings and the estimator.
import mongoose from 'mongoose';
import Package from '../models/Package.js';
import { ApiError } from '../utils/ApiError.js';
import { getSettings, PUBLIC_SETTING_KEYS } from '../services/settings.js';
import { estimate, getEstimatorConfig } from '../services/estimator.js';

// GET /api/packages
export async function listPackages(req, res) {
  const packages = await Package.find({ active: true }).sort({ capacityKw: 1 }).lean();
  res.json({ success: true, packages });
}

// GET /api/packages/:id
export async function getPackage(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Package not found');
  const pkg = await Package.findOne({ _id: req.params.id, active: true }).lean();
  if (!pkg) throw ApiError.notFound('Package not found');
  res.json({ success: true, package: pkg });
}

// GET /api/settings/public
export async function publicSettings(req, res) {
  res.json({ success: true, settings: await getSettings(PUBLIC_SETTING_KEYS) });
}

// GET /api/estimator/config
export async function estimatorConfig(req, res) {
  res.json({ success: true, config: await getEstimatorConfig() });
}

// POST /api/estimator/estimate  (nothing is saved)
export async function runEstimate(req, res) {
  res.json({ success: true, inputs: req.body, result: await estimate(req.body) });
}
