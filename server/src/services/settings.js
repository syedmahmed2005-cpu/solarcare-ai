// Reads admin-editable settings with safe defaults.
import Setting from '../models/Setting.js';
import { config } from '../config/env.js';

export const SETTING_DEFAULTS = {
  advancePaymentPercent: 30,
  peakSunHours: 5,
  systemEfficiency: 0.8,
  supportWhatsapp: config.supportWhatsapp || '',
  adminWhatsapp: config.adminWhatsapp || '',
  adminNotificationEmail: config.brevo.senderEmail || '',
  paymentAccounts: [],
};

// Settings that anyone (including guests) may read.
export const PUBLIC_SETTING_KEYS = ['advancePaymentPercent', 'peakSunHours', 'systemEfficiency', 'supportWhatsapp', 'paymentAccounts'];

export async function getSettings(keys = Object.keys(SETTING_DEFAULTS)) {
  const docs = await Setting.find({ key: { $in: keys } }).lean();
  const stored = Object.fromEntries(docs.map((d) => [d.key, d.value]));
  return Object.fromEntries(keys.map((k) => [k, stored[k] ?? SETTING_DEFAULTS[k]]));
}
