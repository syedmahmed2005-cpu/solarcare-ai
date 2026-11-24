// Settings module controller: public settings for the website (advance %, support WhatsApp,
// bank details) and the admin Settings page (read + save, with package prices).
import Setting, { PUBLIC_SETTING_KEYS, ADMIN_SETTING_KEYS } from '../models/Setting.js';
import Package from '../models/Package.js';

// GET /api/settings/public — settings that guests and customers may see.
export async function getPublicSettings(req, res) {
  res.json({ success: true, settings: await Setting.getMany(PUBLIC_SETTING_KEYS) });
}

// GET /api/admin/settings — editable settings plus all packages for the price table (admin).
export async function getAdminSettings(req, res) {
  const [settings, packages] = await Promise.all([
    Setting.getMany(ADMIN_SETTING_KEYS),
    Package.find().sort({ capacityKw: 1 }).select('name capacityKw systemType price active').lean(),
  ]);
  res.json({ success: true, settings, packages });
}

// PUT /api/admin/settings — saves the editable settings (admin).
export async function updateAdminSettings(req, res) {
  for (const key of ADMIN_SETTING_KEYS) {
    if (req.body[key] !== undefined) await Setting.setValue(key, req.body[key]);
  }
  res.json({ success: true, settings: await Setting.getMany(ADMIN_SETTING_KEYS) });
}
