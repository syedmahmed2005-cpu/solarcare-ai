// Demo-day data seed (npm run seed:demo in server/): fake Lahore customers, 3 technicians, orders in every
// status over the last 30 days, warranties, tickets, reviews and saved quotes. Dry-run safe: all phone
// numbers are fake, all emails are syedmahmed2005+alias@gmail.com. It refuses to run if orders already
// exist, and it never deletes anything. Run `npm run seed` first (packages, inventory, settings).
import { connectDB, disconnectDB } from '../config/db.js';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Package from '../models/Package.js';
import InventoryItem from '../models/InventoryItem.js';
import Setting from '../models/Setting.js';
import Order from '../models/Order.js';
import Quote from '../models/Quote.js';
import Appointment from '../models/Appointment.js';
import Warranty from '../models/Warranty.js';
import Ticket from '../models/Ticket.js';
import Review from '../models/Review.js';
import Counter from '../models/Counter.js';

const PASSWORD = 'Customer@12345';
const TECH_PASSWORD = 'Tech@12345';
const alias = (name) => `syedmahmed2005+${name}@gmail.com`;
const photo = (text) => `https://placehold.co/800x600/png?text=${encodeURIComponent(text)}`;
const mapUrl = (text) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;

// Demo customers (fake 923451140xxx numbers; Fatima Noor is the one for the WhatsApp demo).
const CUSTOMERS = [
  { key: 'fatima', name: 'Fatima Noor', phone: '923451140001', line1: 'House 88, Street 12, Phase 5', area: 'DHA' },
  { key: 'hamza', name: 'Hamza Sheikh', phone: '923451140002', line1: 'House 21, Block B2', area: 'Johar Town' },
  { key: 'zainab', name: 'Zainab Qureshi', phone: '923451140003', line1: 'Flat 4, 12 Main Boulevard', area: 'Gulberg' },
  { key: 'bilal', name: 'Bilal Chaudhry', phone: '923451140004', line1: 'House 9, Street 3', area: 'Model Town' },
  { key: 'maryam', name: 'Maryam Iqbal', phone: '923451140005', line1: 'House 140, Sector C', area: 'Bahria Town' },
  { key: 'usama', name: 'Usama Farooq', phone: '923451140006', line1: 'House 52, Block F', area: 'Wapda Town' },
  { key: 'hira', name: 'Hira Siddiqui', phone: '923451140007', line1: 'House 17, Block K', area: 'Valencia' },
  { key: 'tariq', name: 'Tariq Mehmood', phone: '923451140008', line1: 'House 6, Street 9', area: 'Cantt' },
];

// The third technician (Ali Raza and Usman Tariq come from the main seed).
const NEW_TECH = {
  name: 'Hassan Javed',
  email: 'hassan.tech@solarcare.test',
  phone: '923451140103',
  address: { line1: 'House 33, Block D', area: 'Faisal Town', city: 'Lahore' },
  profile: { skills: ['installation', 'inverter', 'wiring', 'maintenance'], serviceAreas: ['Cantt', 'Faisal Town', 'Iqbal Town', 'Samanabad', 'Shadman', 'Valencia'] },
};

// Starting stock before the demo installations are applied (2 items stay low on purpose).
const BASE_STOCK = {
  'PNL-585-NB': 200, 'INV-OG-3K': 6, 'INV-HY-3K': 6, 'INV-HY-5K': 8, 'INV-HY-6K': 8, 'INV-HY-8K': 8, 'INV-HY-10K': 2, 'INV-HY-12K': 3,
  'INV-OG-15K': 3, 'BAT-LFP-5': 12, 'BAT-LFP-10': 4, 'STR-GI-KW': 150, 'CBL-DC-6': 1200, 'CBL-AC-10': 400, 'ACC-MC4': 300, 'PRT-DCB': 25, 'PRT-EARTH': 25,
};

// Pakistan time (UTC+5): a Date for "daysAgo days ago at hour:minute", negative = in the future.
function pk(daysAgo, hour = 10, minute = 0) {
  const pkNow = new Date(Date.now() + 5 * 3600000);
  return new Date(Date.UTC(pkNow.getUTCFullYear(), pkNow.getUTCMonth(), pkNow.getUTCDate() - daysAgo, hour - 5, minute));
}
const hoursAfter = (date, h) => new Date(date.getTime() + h * 3600000);

// Orders: created = days ago, plus what happened next. Sorted oldest first so IDs follow the dates.
const ORDERS = [
  { c: 'hamza', pkg: 'Home 5 kW', created: 29, status: 'completed', tech: 'usman', install: 23, stars: 5, text: 'Very neat installation, finished in one day and the team explained the app. Bill dropped a lot.' },
  { c: 'fatima', pkg: 'Family 8 kW', created: 27, status: 'completed', tech: 'ali', install: 20, stars: 5, text: 'Professional team, wiring is clean and the monitoring works perfectly.', themes: ['professional', 'clean wiring'] },
  { c: 'zainab', pkg: 'Starter 3 kW', created: 24, status: 'completed', tech: 'ali', install: 17, stars: 4, text: 'Good work. Arrived a little late but the result is fine.' },
  { c: 'tariq', pkg: 'Commercial 15 kW', created: 21, status: 'completed', tech: 'hassan', install: 14, stars: 3, text: 'Work was ok but it took two extra hours and the roof had some leftover cable ends.' },
  { c: 'maryam', pkg: 'Home 5 kW', created: 17, status: 'completed', tech: 'usman', install: 11, stars: 5, text: 'Excellent service and very polite technician.' },
  { c: 'usama', pkg: 'Starter 3 kW', created: 14, status: 'completed', tech: 'usman', install: 8, stars: 2, text: 'Technician came late and the panel area was left untidy. System works though.' },
  { c: 'bilal', pkg: 'Family 8 kW', created: 12, status: 'completed', tech: 'ali', install: 3, stars: null },
  { c: 'hira', pkg: 'Home 5 kW', created: 8, status: 'in_progress', tech: 'hassan', install: 0 },
  { c: 'ayesha', pkg: 'Home 5 kW', created: 9, status: 'scheduled', tech: 'usman', install: -1 },
  { c: 'zainab', pkg: 'Family 8 kW', created: 7, status: 'scheduled', tech: 'ali', install: -2, second: true },
  { c: 'tariq', pkg: 'Home 5 kW', created: 5, status: 'payment_verified', second: true },
  { c: 'usama', pkg: 'Family 8 kW', created: 3, status: 'payment_verified', second: true },
  { c: 'maryam', pkg: 'Starter 3 kW', created: 1, status: 'proof_submitted', second: true },
  { c: 'hira', pkg: 'Starter 3 kW', created: 0, status: 'proof_submitted', second: true },
  { c: 'bilal', pkg: 'Home 5 kW', created: 2, status: 'pending', second: true },
  { c: 'fatima', pkg: 'Starter 3 kW', created: 0, status: 'pending', second: true },
].sort((a, b) => b.created - a.created);

// Creates or finds an account by email (demo accounts get a known password).
async function ensureUser(fields, password) {
  let user = await User.findOne({ email: fields.email });
  if (!user) {
    user = new User(fields);
    await user.setPassword(password);
    await user.save();
  }
  return user;
}

// Builds the payment fields and history for an order that got at least a proof.
function paymentFor(order, spec, admin, createdAt, index) {
  const reference = `MZN${String(7340000 + index * 137)}`;
  const submittedAt = hoursAfter(createdAt, 3);
  const base = { reference, amount: order.advanceAmount, proofUrl: photo(`Demo payment proof ${order.orderId}`), submittedAt };
  const history = [{ action: 'submitted', reference, amount: order.advanceAmount, proofUrl: base.proofUrl, by: order.customer, at: submittedAt }];
  if (spec.status === 'proof_submitted') {
    return { payment: { ...base, status: 'submitted', verification: { method: 'gmail_meezan', outcome: 'no_match', attempts: 2, checkedAt: hoursAfter(submittedAt, 0.1) } }, history };
  }
  const verifiedAt = hoursAfter(submittedAt, index % 2 ? 1 : 0.05);
  const auto = index % 2 === 0;
  history.push({ action: 'verified', reference, amount: order.advanceAmount, note: auto ? 'Matched a Meezan credit email' : 'Checked by admin', by: auto ? undefined : admin._id, at: verifiedAt });
  return {
    payment: { ...base, status: 'verified', verifiedAt, verifiedBy: admin._id, receiptNo: `RC-${order.orderId.slice(3)}`, verification: { method: auto ? 'gmail_meezan' : 'admin', outcome: auto ? 'matched' : undefined, attempts: auto ? 1 : 0, checkedAt: verifiedAt } },
    history,
    verifiedAt,
  };
}

async function seedDemo() {
  await connectDB();
  if (await Order.countDocuments()) throw new Error('Orders already exist. This script only seeds an empty order list (it never deletes).');

  const admin = await User.findOne({ role: 'admin' });
  const packages = Object.fromEntries((await Package.find()).map((p) => [p.name, p]));
  if (!admin || !Object.keys(packages).length) throw new Error('Run `npm run seed` first.');
  const warrantyYears = (await Setting.getMany(['warrantyYears'])).warrantyYears;

  // Starting stock, so the demo installations below leave sensible levels.
  for (const [sku, quantity] of Object.entries(BASE_STOCK)) await InventoryItem.updateOne({ sku }, { $set: { quantity, reserved: 0 } });

  // People
  const people = {};
  for (const c of CUSTOMERS) {
    people[c.key] = await ensureUser({ role: 'customer', name: c.name, email: alias(c.key), phone: c.phone, address: { line1: c.line1, area: c.area, city: 'Lahore' } }, PASSWORD);
    people[c.key].area = c.area;
  }
  people.ayesha = await User.findOne({ email: 'customer@solarcare.test' });
  people.ali = await User.findOne({ email: 'ali.tech@solarcare.test' });
  people.usman = await User.findOne({ email: 'usman.tech@solarcare.test' });
  const { profile, ...techFields } = NEW_TECH;
  people.hassan = await ensureUser({ ...techFields, role: 'technician' }, TECH_PASSWORD);
  await TechnicianProfile.updateOne({ user: people.hassan._id }, { $setOnInsert: { user: people.hassan._id, ...profile } }, { upsert: true });
  await TechnicianProfile.updateMany({ user: { $in: [people.ali._id, people.usman._id, people.hassan._id] } }, { $set: { ratingAvg: 0, ratingCount: 0, activeJobs: 0, leaveDays: [] } });

  const orders = {}; // by index
  const appointments = {};
  let i = 0;
  for (const spec of ORDERS) {
    const customer = people[spec.c];
    const pkg = packages[spec.pkg];
    const createdAt = pk(spec.created, 11 - (i % 3), 15 * (i % 4));
    const area = customer.address?.area || people[spec.c].area;
    const address = { line1: spec.second ? `Plot ${20 + i}, Main Road` : customer.address.line1, area, city: 'Lahore' };
    address.mapUrl = mapUrl(`${address.line1}, ${address.area}, Lahore`);
    const order = new Order({
      customer: customer._id, package: pkg._id,
      system: { name: pkg.name, capacityKw: pkg.capacityKw },
      address, preferredDate: pk(spec.created - 5, 10), totalAmount: pkg.price, advancePercent: 30,
      status: 'pending', statusHistory: [{ status: 'pending', note: 'Order placed', at: createdAt }],
      createdAt, updatedAt: createdAt,
    });
    await order.validate(); // assigns the order ID and the advance amount

    let verifiedAt;
    if (spec.status !== 'pending') {
      const pay = paymentFor(order, spec, admin, createdAt, i);
      order.set('payment', pay.payment);
      order.paymentHistory = pay.history;
      verifiedAt = pay.verifiedAt;
      if (verifiedAt) {
        order.status = 'payment_verified';
        order.statusHistory.push({ status: 'payment_verified', note: 'Advance payment verified', by: admin._id, at: verifiedAt });
      }
    }

    if (spec.tech) {
      const tech = people[spec.tech];
      const start = pk(spec.install, spec.status === 'in_progress' ? 9 : 10);
      const done = spec.status === 'completed';
      const appt = new Appointment({
        type: 'installation', order: order._id, technician: tech._id, customer: customer._id, scheduledAt: start, durationHours: 6,
        status: done ? 'completed' : spec.status === 'in_progress' ? 'in_progress' : 'scheduled',
        location: { address: `${address.line1}, ${address.area}, Lahore`, mapUrl: address.mapUrl },
        equipment: pkg.components.map((c) => `${c.quantity} × ${c.sku}`),
        notes: 'Demo installation', reminderSent: spec.install >= 0, etaSent: spec.install >= 0,
        createdAt: hoursAfter(verifiedAt, 20), statusHistory: [{ status: 'scheduled', by: admin._id, at: hoursAfter(verifiedAt, 20) }],
      });
      if (spec.status !== 'scheduled') {
        appt.startedAt = start;
        appt.statusHistory.push({ status: 'in_progress', by: tech._id, at: start });
      }
      if (done) {
        appt.completedAt = hoursAfter(start, 5.5);
        appt.photos = [photo(`Installed panels ${order.orderId}`), photo(`Inverter and wiring ${order.orderId}`)];
        appt.workNotes = [{ text: 'Panels mounted, DC/AC wiring tested, inverter commissioned and monitoring app shown to the customer.', by: tech._id, at: appt.completedAt }];
        appt.statusHistory.push({ status: 'completed', by: tech._id, at: appt.completedAt });
        if (spec.install > 3) appt.ratingRequestSentAt = hoursAfter(appt.completedAt, 3); // the newest one is left for the n8n rating request
      } else if (spec.status === 'in_progress') {
        appt.workNotes = [{ text: 'Structure fixed on the roof, panels going up.', by: tech._id, at: hoursAfter(start, 1) }];
      }
      await appt.save();
      appointments[i] = appt;

      // Stock: reserved for scheduled / in-progress jobs, consumed for finished ones.
      const reservedItems = await InventoryItem.reserveForOrder(pkg.components, order, admin._id);
      order.installation = { technician: tech._id, appointment: appt._id, scheduledAt: start, reservedItems };
      order.status = spec.status === 'completed' ? 'in_progress' : spec.status;
      order.statusHistory.push({ status: 'scheduled', note: `Installation with ${tech.name}`, by: admin._id, at: appt.createdAt });
      if (spec.status !== 'scheduled') order.statusHistory.push({ status: 'in_progress', note: 'Installation started', by: tech._id, at: start });
      if (!done) await TechnicianProfile.updateOne({ user: tech._id }, { $inc: { activeJobs: 1 } });
      if (done) {
        await InventoryItem.consumeForOrder(reservedItems, order, tech._id);
        order.set({ status: 'completed', 'installation.completedAt': appt.completedAt, 'installation.photos': appt.photos, 'installation.receiptNo': `IR-${order.orderId.slice(3)}`, 'installation.notes': appt.workNotes[0].text });
        order.statusHistory.push({ status: 'completed', note: 'Installation completed', by: tech._id, at: appt.completedAt });
        await order.save();
        const populated = await Order.findById(order._id).populate('package');
        const warranty = await Warranty.activateForOrder(populated, appt.completedAt, warrantyYears);
        await Order.updateOne({ _id: order._id }, { $set: { warranty: warranty._id } });
        order.warranty = warranty._id;
      }
    }
    await order.save();
    orders[i] = order;
    i += 1;
  }

  // Reviews for the finished installations (stars as given; sentiment from the stars).
  const profileTotals = {};
  const addReview = async ({ customer, technician, appointment, jobType, order, ticket, stars, text, themes }) => {
    await Review.create({
      customer: customer._id, technician: technician._id, appointment: appointment._id, jobType, order: order?._id, ticket: ticket?._id,
      stars, text, source: stars === 2 ? 'whatsapp' : 'web', sentiment: stars >= 4 ? 'positive' : stars === 3 ? 'neutral' : 'negative',
      themes: themes || (stars >= 4 ? ['professional', 'good work'] : ['late arrival', 'cleanliness']), analyzedBy: 'keywords',
      createdAt: hoursAfter(appointment.completedAt, 6),
    });
    const t = (profileTotals[String(technician._id)] ||= { sum: 0, count: 0 });
    t.sum += stars;
    t.count += 1;
  };
  for (const [idx, spec] of ORDERS.entries()) {
    if (spec.status === 'completed' && spec.stars) {
      await addReview({ customer: people[spec.c], technician: people[spec.tech], appointment: appointments[idx], jobType: 'installation', order: orders[idx], stars: spec.stars, text: spec.text, themes: spec.themes });
    }
  }
  const orderOf = (customerKey) => orders[ORDERS.findIndex((o) => o.c === customerKey && o.status === 'completed')];

  // Tickets (oldest first so the IDs follow the dates)
  const hamzaOrder = orderOf('hamza');
  const t1 = new Ticket({
    customer: people.hamza._id, order: hamzaOrder._id, category: 'low_output', priority: 'normal', source: 'web', status: 'resolved', classifiedBy: 'keywords',
    description: 'Daily generation looks lower than the first weeks, around 20% less on clear days.',
    aiSummary: 'Customer reports about 20% lower output than at commissioning on clear days.',
    warranty: { underWarranty: true, part: 'Installation workmanship', note: 'Within the installation warranty' },
    createdAt: pk(10, 12), resolvedAt: pk(7, 16),
  });
  await t1.save();
  const visit1 = await Appointment.create({
    type: 'service', ticket: t1._id, order: hamzaOrder._id, technician: people.usman._id, customer: people.hamza._id, scheduledAt: pk(7, 13), durationHours: 3,
    status: 'completed', startedAt: pk(7, 13), completedAt: pk(7, 15), reminderSent: true, etaSent: true, ratingRequestSentAt: pk(7, 17),
    location: { address: `${hamzaOrder.address.line1}, ${hamzaOrder.address.area}, Lahore`, mapUrl: hamzaOrder.address.mapUrl },
    photos: [photo(`Panel cleaning ${t1.ticketId}`)],
    workNotes: [{ text: 'Dust and bird droppings on the lower row. Cleaned all panels and tightened two MC4 connectors; output back to normal.', by: people.usman._id, at: pk(7, 15) }],
    statusHistory: [{ status: 'scheduled', at: pk(9, 10) }, { status: 'in_progress', at: pk(7, 13) }, { status: 'completed', at: pk(7, 15) }],
  });
  t1.set({ assignedTechnician: people.usman._id, appointment: visit1._id, visitConfirmation: { status: 'confirmed', at: pk(8, 10) } });
  t1.history.push({ status: 'visit_scheduled', note: 'Visit booked', at: pk(9, 10) }, { status: 'resolved', note: 'Cleaned panels and tightened connectors', by: people.usman._id, at: pk(7, 16) });
  await t1.save();
  await Order.updateOne({ _id: hamzaOrder._id }, { $push: { serviceHistory: { date: pk(7, 15), ticket: t1._id, ticketId: t1.ticketId, appointment: visit1._id, technician: people.usman._id, technicianName: people.usman.name, problem: t1.description, workDone: visit1.workNotes[0].text, photos: visit1.photos } } });
  await addReview({ customer: people.hamza, technician: people.usman, appointment: visit1, jobType: 'service', order: hamzaOrder, ticket: t1, stars: 5, text: 'Quick visit, the problem was fixed the same day.', themes: ['quick fix', 'professional'] });

  const zainabOrder = orderOf('zainab');
  await Ticket.create({
    customer: people.zainab._id, order: zainabOrder._id, category: 'inverter_error', priority: 'normal', source: 'web', status: 'in_review', classifiedBy: 'keywords',
    description: 'The inverter shows an intermittent grid-fault code in the evening and then restarts.',
    aiSummary: 'Intermittent grid-fault code on the inverter in the evening, self-restarts.',
    warranty: { underWarranty: true, part: 'Inverter', note: 'Inverter warranty is active' },
    createdAt: pk(4, 9), history: [{ status: 'open', note: 'Ticket created', at: pk(4, 9) }, { status: 'in_review', note: 'Admin is reviewing the fault code', by: admin._id, at: pk(3, 9) }],
  });

  const fatimaOrder = orderOf('fatima');
  const t3 = new Ticket({
    customer: people.fatima._id, order: fatimaOrder._id, category: 'wiring', priority: 'high', source: 'bot', status: 'visit_scheduled', classifiedBy: 'keywords',
    safetyRelated: true, safetyReason: 'Sparks reported near the DC breaker', requiresVisit: true,
    description: 'I saw sparks and smelled something burning near the DC breaker box this morning.',
    aiSummary: 'Safety report: sparks and burning smell at the DC breaker box.',
    escalationReason: 'Safety keywords (sparks, burning smell): self-service stopped and a technician visit was booked.',
    attemptedSteps: ['Customer was told to switch the system off and keep away from the box'],
    warranty: { underWarranty: true, part: 'Installation workmanship', note: 'Within the installation warranty' },
    createdAt: pk(0, 8),
  });
  await t3.save();
  const visit3 = await Appointment.create({
    type: 'service', ticket: t3._id, order: fatimaOrder._id, technician: people.ali._id, customer: people.fatima._id, scheduledAt: pk(-1, 9), durationHours: 3, status: 'scheduled',
    location: { address: `${fatimaOrder.address.line1}, ${fatimaOrder.address.area}, Lahore`, mapUrl: fatimaOrder.address.mapUrl },
    notes: 'Safety ticket: auto-booked, earliest slot', statusHistory: [{ status: 'scheduled', at: pk(0, 8, 5) }],
  });
  await TechnicianProfile.updateOne({ user: people.ali._id }, { $inc: { activeJobs: 1 } });
  t3.set({ assignedTechnician: people.ali._id, appointment: visit3._id, visitConfirmation: { status: 'pending' } });
  t3.history.push({ status: 'visit_scheduled', note: 'Visit booked automatically (safety)', at: pk(0, 8, 5) });
  await t3.save();

  const bilalOrder = orderOf('bilal');
  await Ticket.create({
    customer: people.bilal._id, order: bilalOrder._id, category: 'other', priority: 'normal', source: 'web', status: 'open', classifiedBy: 'keywords',
    description: 'How do I apply for the net-metering connection with LESCO and what papers do you need from me?',
    aiSummary: 'Customer asks how to apply for net metering and which documents are needed.',
    createdAt: pk(0, 7), history: [{ status: 'open', note: 'Ticket created', at: pk(0, 7) }],
  });

  // Technician ratings, saved quotes, counters
  for (const [techId, t] of Object.entries(profileTotals)) {
    await TechnicianProfile.updateOne({ user: techId }, { $set: { ratingAvg: Math.round((t.sum / t.count) * 10) / 10, ratingCount: t.count } });
  }
  const quoteSpecs = [
    ['hira', 'house', 'Valencia, Lahore', 1100, 800, 2, 'Home 5 kW', 2],
    ['maryam', 'house', 'Bahria Town, Lahore', 1800, 1300, 3, 'Family 8 kW', 1],
    ['tariq', 'shop', 'Cantt, Lahore', 900, 1500, 1, 'Starter 3 kW', 0],
  ];
  for (const [key, propertyType, location, roofAreaSqft, monthlyUnits, acs, pkgName, daysAgo] of quoteSpecs) {
    const pkg = packages[pkgName];
    await Quote.create({
      customer: people[key]._id, status: 'saved', selectedOption: 'full', createdAt: pk(daysAgo, 15),
      inputs: { propertyType, location, roofAreaSqft, monthlyUnits, acs, fans: 4 },
      result: {
        recommendedKw: pkg.capacityKw, estimatedPrice: pkg.price, coveragePercent: 100, estimatedMonthlyGeneration: pkg.estimatedMonthlyUnits,
        electricityRatePerUnit: 60, assumptions: ['Demo quote created by the demo seed'],
        options: [{ key: 'full', title: 'Full coverage', name: pkg.name, capacityKw: pkg.capacityKw, panelCount: pkg.panels.count, panelWatts: 585, inverters: [pkg.inverter.capacityKw], inverterLabel: pkg.inverter.model, price: pkg.price, advanceAmount: Math.round(pkg.price * 0.25), coveragePercent: 100 }],
      },
    });
  }
  await Counter.updateOne({ _id: `sc-${new Date().getFullYear()}` }, { $set: { seq: ORDERS.length } }, { upsert: true });
  const ticketCount = await Ticket.countDocuments();
  await Counter.updateOne({ _id: `tk-${new Date().getFullYear()}` }, { $set: { seq: ticketCount } }, { upsert: true });

  console.log(`\nDemo data seeded: ${ORDERS.length} orders, ${ticketCount} tickets, ${await Review.countDocuments()} reviews, ${await Warranty.countDocuments()} warranties, ${quoteSpecs.length} quotes.`);
  console.log(`Customers: ${CUSTOMERS.map((c) => alias(c.key)).join(', ')} (password ${PASSWORD})`);
}

seedDemo()
  .catch((err) => {
    console.error('Demo seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
