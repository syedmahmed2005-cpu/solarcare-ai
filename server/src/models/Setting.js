// Setting model (settings module): admin-editable key/value business settings such as the
// advance %, WhatsApp numbers, bank details and estimator constants.
// Setting.getMany(keys) returns stored values with safe defaults.
import mongoose from 'mongoose';
import { config } from '../config/env.js';

// Default value for every setting that the app reads.
export const SETTING_DEFAULTS = {
  advancePaymentPercent: 30,
  peakSunHours: 5,
  systemEfficiency: 0.8,
  electricityRatePerUnit: 60, // PKR per unit, used for savings and payback in the estimator
  supportWhatsapp: config.supportWhatsapp || '',
  adminWhatsapp: config.adminWhatsapp || '',
  adminNotificationEmail: config.brevo.senderEmail || '',
  paymentAccounts: [],
};

// Settings that anyone (including guests) may read.
export const PUBLIC_SETTING_KEYS = ['advancePaymentPercent', 'peakSunHours', 'systemEfficiency', 'supportWhatsapp', 'paymentAccounts'];

// Settings the admin can change on the Settings page.
export const ADMIN_SETTING_KEYS = ['advancePaymentPercent', 'electricityRatePerUnit', 'supportWhatsapp', 'adminWhatsapp', 'adminNotificationEmail', 'paymentAccounts'];

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: mongoose.Schema.Types.Mixed,
    description: String,
  },
  { timestamps: true },
);

// Returns { key: value } for the given keys, using the default when a key is not stored.
settingSchema.statics.getMany = async function getMany(keys = Object.keys(SETTING_DEFAULTS)) {
  const docs = await this.find({ key: { $in: keys } }).lean();
  const stored = Object.fromEntries(docs.map((d) => [d.key, d.value]));
  return Object.fromEntries(keys.map((k) => [k, stored[k] ?? SETTING_DEFAULTS[k]]));
};

// Saves one setting (creates it if missing).
settingSchema.statics.setValue = function setValue(key, value) {
  return this.findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, returnDocument: 'after' });
};

export default mongoose.model('Setting', settingSchema);
