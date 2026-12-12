// Setting model (settings module): admin-editable key/value business settings such as the
// advance %, WhatsApp numbers, bank details and estimator constants.
// Setting.getMany(keys) returns stored values with safe defaults.
import mongoose from 'mongoose';
import { config } from '../config/env.js';

export const DEFAULT_PAYMENT_ACCOUNTS = [
  {
    method: 'Meezan Bank',
    title: 'SOLAR CARE',
    account: '02340113995888',
    iban: 'PK74MEZN0002340113995888',
  },
];

// Default value for every setting that the app reads.
export const SETTING_DEFAULTS = {
  advancePaymentPercent: 25,
  peakSunHours: 5,
  systemEfficiency: 0.8,
  electricityRatePerUnit: 60, // PKR per unit, used for savings and payback in the estimator
  // Estimator pricing (demo PKR): price = panel kW x panelRatePerKw + inverter + installationFee
  panelWattage: 585, // W per panel (inventory item PNL-585-NB); system kW = panels x wattage
  minBestValueSavingPct: 10, // "Best value" card only if at least this % cheaper than full coverage
  maxDcAcRatio: 1.1, // panels may exceed the inverter rating by up to 10% (panel kW <= inverter kW x ratio)
  panelRatePerKw: 65000, // panels + structure + cabling + protection, per kW
  inverterPrices: { 3: 160000, 5: 230000, 8: 330000, 10: 410000, 12: 490000 }, // per standard size (kW)
  installationFee: 50000, // per system
  supportWhatsapp: config.supportWhatsapp || '',
  adminWhatsapp: config.adminWhatsapp || '',
  adminNotificationEmail: config.adminEmail, // from ADMIN_EMAIL
  paymentAccounts: DEFAULT_PAYMENT_ACCOUNTS,
  ticketOverdueHours: 48, // a ticket still open / in review after this many hours is overdue (n8n alerts on it)
  warrantyYears: { panels: 10, inverter: 5, battery: 5, installation: 1 }, // activated on installation completion
};

// Settings that anyone (including guests) may read.
export const PUBLIC_SETTING_KEYS = ['advancePaymentPercent', 'peakSunHours', 'systemEfficiency', 'supportWhatsapp', 'paymentAccounts'];

// Settings the admin can change on the Settings page.
export const ADMIN_SETTING_KEYS = ['advancePaymentPercent', 'electricityRatePerUnit', 'panelWattage', 'maxDcAcRatio', 'minBestValueSavingPct', 'panelRatePerKw', 'inverterPrices', 'installationFee', 'supportWhatsapp', 'adminWhatsapp', 'adminNotificationEmail', 'paymentAccounts', 'warrantyYears', 'ticketOverdueHours'];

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
  // Older seeded databases contain a demo placeholder. Treat it like a missing value so the
  // real SolarCare account appears immediately; any genuine admin-saved account is preserved.
  if (keys.includes('paymentAccounts')) {
    const accounts = stored.paymentAccounts;
    const placeholder = Array.isArray(accounts) && accounts.some((a) => /demo|details set by admin/i.test(`${a?.title || ''} ${a?.account || ''}`));
    if (!Array.isArray(accounts) || !accounts.length || placeholder) stored.paymentAccounts = DEFAULT_PAYMENT_ACCOUNTS;
  }
  // Legacy databases may still contain the old 30% value. New orders use a
  // smaller 20–25% advance without changing amounts already copied to orders.
  if (keys.includes('advancePaymentPercent')) {
    const advance = Number(stored.advancePaymentPercent);
    if (!Number.isFinite(advance) || advance < 20 || advance > 25) stored.advancePaymentPercent = SETTING_DEFAULTS.advancePaymentPercent;
  }
  return Object.fromEntries(keys.map((k) => [k, stored[k] ?? SETTING_DEFAULTS[k]]));
};

// Saves one setting (creates it if missing).
settingSchema.statics.setValue = function setValue(key, value) {
  return this.findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, returnDocument: 'after' });
};

export default mongoose.model('Setting', settingSchema);
