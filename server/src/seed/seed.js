// Demo data seed (npm run seed in server/): demo accounts, packages with parts lists,
// inventory and settings. Safe to run more than once — it never deletes anything; demo
// accounts get their passwords reset, other data is only added when missing.
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
import { config } from '../config/env.js';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Package from '../models/Package.js';
import InventoryItem from '../models/InventoryItem.js';
import Setting from '../models/Setting.js';

// Demo-only credentials, printed at the end. Never use these in production.
const DEMO_USERS = [
  {
    role: 'admin',
    name: 'SolarCare Admin',
    email: 'admin@solarcare.test',
    phone: '923000000001',
    password: 'Admin@12345',
    address: { line1: 'Head Office, Main Boulevard', area: 'Gulberg III', city: 'Lahore' },
  },
  {
    role: 'technician',
    name: 'Ali Raza',
    email: 'ali.tech@solarcare.test',
    phone: '923000000002',
    password: 'Tech@12345',
    address: { line1: 'House 12, Street 4', area: 'Model Town', city: 'Lahore' },
    profile: {
      skills: ['installation', 'inverter', 'battery', 'net-metering'],
      serviceAreas: ['Gulberg', 'DHA', 'Model Town', 'Garden Town', 'Cantt'],
    },
  },
  {
    role: 'technician',
    name: 'Usman Tariq',
    email: 'usman.tech@solarcare.test',
    phone: '923000000003',
    password: 'Tech@12345',
    address: { line1: 'House 7, Block C', area: 'Johar Town', city: 'Lahore' },
    profile: {
      skills: ['installation', 'wiring', 'maintenance'],
      serviceAreas: ['Johar Town', 'Wapda Town', 'Bahria Town', 'Township', 'Valencia'],
    },
  },
  {
    role: 'customer',
    name: 'Ayesha Khan',
    email: 'customer@solarcare.test',
    phone: '923000000004',
    password: 'Customer@12345',
    address: { line1: 'House 45, Block R', area: 'Johar Town', city: 'Lahore' },
  },
];

const PANEL = 'Tier-1 N-type bifacial 585 W';

// Demo PKR prices. capacityKw values match the estimator's rounding steps.
const PACKAGES = [
  {
    name: 'Starter 3 kW',
    systemType: 'on-grid',
    capacityKw: 3,
    panels: { model: PANEL, wattage: 585, count: 6 },
    inverter: { model: 'On-grid inverter 3 kW', capacityKw: 3 },
    price: 650000,
    estimatedMonthlyUnits: 360,
    specs: ['Lights, fans, fridge and 1 small AC (daytime)', 'Net-metering ready', 'Wi-Fi monitoring app'],
    description: 'Entry system for small homes that want lower bills during the day.',
  },
  {
    name: 'Home 5 kW',
    systemType: 'hybrid',
    capacityKw: 5,
    panels: { model: PANEL, wattage: 585, count: 9 },
    inverter: { model: 'Hybrid inverter 6 kW', capacityKw: 6 },
    battery: { model: 'Lithium (LiFePO4) 5 kWh', capacityKwh: 5 },
    price: 1150000,
    estimatedMonthlyUnits: 600,
    specs: ['Runs 1–2 inverter ACs in daytime', 'Battery backup for load-shedding', 'Net-metering ready'],
    description: 'The most popular choice for a 5–10 marla house.',
  },
  {
    name: 'Family 8 kW',
    systemType: 'hybrid',
    capacityKw: 8,
    panels: { model: PANEL, wattage: 585, count: 14 },
    inverter: { model: 'Hybrid inverter 8 kW', capacityKw: 8 },
    battery: { model: 'Lithium (LiFePO4) 5 kWh', capacityKwh: 5 },
    price: 1750000,
    estimatedMonthlyUnits: 960,
    specs: ['Runs 2–3 inverter ACs in daytime', 'Battery backup for essential loads', 'Net-metering ready'],
    description: 'For 10 marla – 1 kanal homes with several ACs.',
  },
  {
    name: 'Premium 10 kW',
    systemType: 'hybrid',
    capacityKw: 10,
    panels: { model: PANEL, wattage: 585, count: 18 },
    inverter: { model: 'Hybrid inverter 10 kW', capacityKw: 10 },
    battery: { model: 'Lithium (LiFePO4) 10 kWh', capacityKwh: 10 },
    price: 2350000,
    estimatedMonthlyUnits: 1200,
    specs: ['Runs 3–4 inverter ACs in daytime', 'Extended battery backup', 'Net-metering ready'],
    description: 'For large homes and small offices.',
  },
  {
    name: 'Commercial 15 kW',
    systemType: 'on-grid',
    capacityKw: 15,
    panels: { model: PANEL, wattage: 585, count: 26 },
    inverter: { model: 'Three-phase on-grid inverter 15 kW', capacityKw: 15 },
    price: 3100000,
    estimatedMonthlyUnits: 1800,
    warrantyYears: { panels: 12, inverter: 5, installation: 2 },
    specs: ['Three-phase supply', 'Shops, offices and small factories', 'Net-metering ready'],
    description: 'Maximum savings for daytime commercial loads.',
  },
];

// Bill of materials per package (inventory SKUs). Checked and reserved when an installation is scheduled.
const PACKAGE_COMPONENTS = {
  'Starter 3 kW': [
    ['PNL-585-NB', 6], ['INV-OG-3K', 1], ['STR-GI-KW', 3], ['CBL-DC-6', 40], ['CBL-AC-10', 20], ['ACC-MC4', 4], ['PRT-DCB', 1], ['PRT-EARTH', 1],
  ],
  'Home 5 kW': [
    ['PNL-585-NB', 9], ['INV-HY-6K', 1], ['BAT-LFP-5', 1], ['STR-GI-KW', 5], ['CBL-DC-6', 60], ['CBL-AC-10', 20], ['ACC-MC4', 6], ['PRT-DCB', 1], ['PRT-EARTH', 1],
  ],
  'Family 8 kW': [
    ['PNL-585-NB', 14], ['INV-HY-8K', 1], ['BAT-LFP-5', 1], ['STR-GI-KW', 8], ['CBL-DC-6', 90], ['CBL-AC-10', 25], ['ACC-MC4', 8], ['PRT-DCB', 1], ['PRT-EARTH', 1],
  ],
  'Premium 10 kW': [
    ['PNL-585-NB', 18], ['INV-HY-10K', 1], ['BAT-LFP-10', 1], ['STR-GI-KW', 10], ['CBL-DC-6', 110], ['CBL-AC-10', 25], ['ACC-MC4', 10], ['PRT-DCB', 1], ['PRT-EARTH', 1],
  ],
  'Commercial 15 kW': [
    ['PNL-585-NB', 26], ['INV-OG-15K', 1], ['STR-GI-KW', 15], ['CBL-DC-6', 150], ['CBL-AC-10', 30], ['ACC-MC4', 14], ['PRT-DCB', 2], ['PRT-EARTH', 1],
  ],
};

const INVENTORY = [
  { name: `${PANEL} panel`, category: 'panel', sku: 'PNL-585-NB', quantity: 140, unit: 'pcs', lowStockThreshold: 30, unitCost: 32000 },
  { name: 'On-grid inverter 3 kW', category: 'inverter', sku: 'INV-OG-3K', quantity: 6, unit: 'pcs', lowStockThreshold: 2, unitCost: 140000 },
  // Standard inverter sizes used by the estimator (3, 5, 8, 10, 12 kW; see services/estimator.js INVERTERS)
  { name: 'Hybrid inverter 3 kW', category: 'inverter', sku: 'INV-HY-3K', quantity: 6, unit: 'pcs', lowStockThreshold: 2, unitCost: 130000 },
  { name: 'Hybrid inverter 5 kW', category: 'inverter', sku: 'INV-HY-5K', quantity: 8, unit: 'pcs', lowStockThreshold: 3, unitCost: 190000 },
  { name: 'Hybrid inverter 12 kW', category: 'inverter', sku: 'INV-HY-12K', quantity: 3, unit: 'pcs', lowStockThreshold: 1, unitCost: 400000 },
  { name: 'Hybrid inverter 6 kW', category: 'inverter', sku: 'INV-HY-6K', quantity: 8, unit: 'pcs', lowStockThreshold: 3, unitCost: 260000 },
  { name: 'Hybrid inverter 8 kW', category: 'inverter', sku: 'INV-HY-8K', quantity: 4, unit: 'pcs', lowStockThreshold: 2, unitCost: 340000 },
  { name: 'Hybrid inverter 10 kW', category: 'inverter', sku: 'INV-HY-10K', quantity: 2, unit: 'pcs', lowStockThreshold: 3, unitCost: 420000 },
  { name: 'Three-phase on-grid inverter 15 kW', category: 'inverter', sku: 'INV-OG-15K', quantity: 1, unit: 'pcs', lowStockThreshold: 1, unitCost: 520000 },
  { name: 'Lithium (LiFePO4) battery 5 kWh', category: 'battery', sku: 'BAT-LFP-5', quantity: 10, unit: 'pcs', lowStockThreshold: 4, unitCost: 290000 },
  { name: 'Lithium (LiFePO4) battery 10 kWh', category: 'battery', sku: 'BAT-LFP-10', quantity: 3, unit: 'pcs', lowStockThreshold: 2, unitCost: 540000 },
  { name: 'Galvanised mounting structure (per kW)', category: 'structure', sku: 'STR-GI-KW', quantity: 60, unit: 'kW set', lowStockThreshold: 15, unitCost: 9000 },
  { name: 'DC solar cable 6 mm²', category: 'cable', sku: 'CBL-DC-6', quantity: 900, unit: 'm', lowStockThreshold: 200, unitCost: 280 },
  { name: 'AC cable 10 mm²', category: 'cable', sku: 'CBL-AC-10', quantity: 150, unit: 'm', lowStockThreshold: 200, unitCost: 650 },
  { name: 'MC4 connector pair', category: 'accessory', sku: 'ACC-MC4', quantity: 300, unit: 'pairs', lowStockThreshold: 60, unitCost: 350 },
  { name: 'DC breaker + SPD combiner box', category: 'protection', sku: 'PRT-DCB', quantity: 12, unit: 'pcs', lowStockThreshold: 5, unitCost: 14000 },
  { name: 'Earthing kit', category: 'protection', sku: 'PRT-EARTH', quantity: 9, unit: 'kits', lowStockThreshold: 5, unitCost: 8500 },
];

const SETTINGS = [
  { key: 'advancePaymentPercent', value: 30, description: 'Advance payment required to confirm an order (%)' },
  { key: 'supportWhatsapp', value: config.supportWhatsapp || '', description: 'Support WhatsApp number for escalation alerts' },
  { key: 'adminWhatsapp', value: config.adminWhatsapp || '', description: 'Admin WhatsApp number for daily summaries' },
  { key: 'peakSunHours', value: 5, description: 'Average peak sun hours per day used by the estimator (Pakistan)' },
  { key: 'systemEfficiency', value: 0.8, description: 'Overall system efficiency used by the estimator' },
  { key: 'electricityRatePerUnit', value: 60, description: 'Electricity rate (PKR per unit) used for savings and payback in the estimator' },
  { key: 'ticketOverdueHours', value: 48, description: 'A ticket still open or in review after this many hours is overdue' },
  { key: 'warrantyYears', value: { panels: 10, inverter: 5, battery: 5, installation: 1 }, description: 'Warranty years per part, activated when an installation is completed' },
  { key: 'panelWattage', value: 585, description: 'Estimator: watts per panel (inventory item PNL-585-NB)' },
  { key: 'maxDcAcRatio', value: 1.1, description: 'Estimator: panel kW may exceed the inverter rating by up to this ratio (1.10 = 10%)' },
  { key: 'minBestValueSavingPct', value: 10, description: 'Estimator: show Best value only if it is at least this % cheaper than full coverage' },
  { key: 'panelRatePerKw', value: 65000, description: 'Estimator: panels + structure + cabling + protection, PKR per kW' },
  { key: 'inverterPrices', value: { 3: 160000, 5: 230000, 8: 330000, 10: 410000, 12: 490000 }, description: 'Estimator: price per standard inverter size (kW to PKR)' },
  { key: 'installationFee', value: 50000, description: 'Estimator: installation fee per system (PKR)' },
  {
    key: 'paymentAccounts',
    value: [{ method: 'Bank transfer', title: 'SolarCare (Demo)', account: 'Demo account – details set by admin' }],
    description: 'Where customers send the advance payment',
  },
  {
    key: 'adminNotificationEmail',
    value: config.adminEmail, // from ADMIN_EMAIL, never the no-reply sender
    description: 'Email address that receives admin alerts (e.g. new payment proofs)',
  },
];

// Creates or updates a demo account (and its technician profile).
async function upsertUser(data) {
  const { password, profile, ...fields } = data;
  let user = await User.findOne({ email: fields.email });
  const created = !user;
  if (!user) user = new User(fields);
  else user.set({ ...fields, isActive: true });
  await user.setPassword(password);
  await user.save();

  if (profile) {
    await TechnicianProfile.updateOne(
      { user: user._id },
      { $setOnInsert: { user: user._id, ...profile } },
      { upsert: true },
    );
  }
  return { user, created };
}

// Inserts items whose key is not in the database yet; returns how many.
async function insertMissing(Model, items, keyField) {
  let inserted = 0;
  for (const item of items) {
    const res = await Model.updateOne({ [keyField]: item[keyField] }, { $setOnInsert: item }, { upsert: true });
    if (res.upsertedCount) inserted += 1;
  }
  return inserted;
}

// Runs the whole seed and prints the demo accounts.
async function seed() {
  await connectDB();
  // Make sure unique indexes exist before inserting.
  // syncIndexes only adds/removes indexes; it never deletes documents.
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));

  const accounts = [];
  for (const u of DEMO_USERS) {
    const { created } = await upsertUser(u);
    accounts.push({ role: u.role, name: u.name, email: u.email, password: u.password, status: created ? 'created' : 'updated' });
  }

  const pkgCount = await insertMissing(Package, PACKAGES, 'name');
  const invCount = await insertMissing(InventoryItem, INVENTORY, 'sku');
  const setCount = await insertMissing(Setting, SETTINGS, 'key');

  // Add the bill of materials to packages that do not have one yet (admin edits are kept).
  let bomCount = 0;
  for (const [name, list] of Object.entries(PACKAGE_COMPONENTS)) {
    const components = list.map(([sku, quantity]) => ({ sku, quantity }));
    const res = await Package.updateOne(
      { name, $or: [{ components: { $exists: false } }, { components: { $size: 0 } }] },
      { $set: { components } },
    );
    bomCount += res.modifiedCount;
  }

  console.log('\nSeed complete');
  console.log(`  package parts lists: ${bomCount} added`);
  console.log(`  packages:  ${pkgCount} added (${PACKAGES.length} total in seed)`);
  console.log(`  inventory: ${invCount} added (${INVENTORY.length} total in seed)`);
  console.log(`  settings:  ${setCount} added (${SETTINGS.length} total in seed)`);
  console.log('\nDemo accounts (demo use only):');
  console.table(accounts);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
