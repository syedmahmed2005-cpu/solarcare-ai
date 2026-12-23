// Demo-day data seed (npm run seed:demo in server/): writes the story in demoRecords.js (customers at
// every stage, technicians with free slots, tickets, reviews, warranties, quotes, low stock) to the
// database, with dates counted from the demo day. Run `npm run seed` first.
//
//   npm run seed:demo -- --day=2026-12-23 --whatsapp=923XXXXXXXXX --keep-chats=923XXXXXXXXX --reset
//     --day       the demo day (default: today in Pakistan)
//     --whatsapp  real number for the WhatsApp demo customer, Fatima Noor (default: a blocked number)
//     --keep-chats  numbers (comma-separated) whose WhatsApp chat and outbox messages --reset keeps
//     --reset     first deletes all orders, tickets, visits, reviews, warranties, quotes, chats and
//                 notifications, and the demo accounts. Settings, packages, inventory items, the
//                 knowledge base and real accounts are kept. Take a backup before using it.
// Without --reset it refuses to run while orders exist, and deletes nothing.
import { readFile } from 'node:fs/promises';
import { connectDB, disconnectDB } from '../config/db.js';
import { config } from '../config/env.js';
import { uploadBuffer } from '../config/cloudinary.js';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Package from '../models/Package.js';
import InventoryItem from '../models/InventoryItem.js';
import InventorySupplier from '../models/InventorySupplier.js';
import StockMovement from '../models/StockMovement.js';
import Setting from '../models/Setting.js';
import Order from '../models/Order.js';
import Quote from '../models/Quote.js';
import Appointment from '../models/Appointment.js';
import Warranty from '../models/Warranty.js';
import Ticket from '../models/Ticket.js';
import Review from '../models/Review.js';
import Counter from '../models/Counter.js';
import Notification from '../models/Notification.js';
import ChatSession from '../models/ChatSession.js';
import { estimate } from '../services/estimator.js';
import { SAFETY_ADVICE, CATEGORY_LABELS, warrantyCheck } from '../services/tickets.js';
import { pkDateString } from '../utils/helpers.js';
import { alias, CUSTOMERS, WHATSAPP_GUEST, HASSAN, SUPPLIERS, AVAILABLE_AFTER, ORDERS, SAVED_QUOTES, TICKETS } from './demoRecords.js';

// ---- Command-line options ----
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const RESET = process.argv.includes('--reset');
const DEMO_DAY = option('day') || pkDateString();
const WHATSAPP_PHONE = option('whatsapp') || CUSTOMERS[0].phone;
const KEEP_CHATS = (option('keep-chats') || '').split(',').filter(Boolean);

const PASSWORD = 'Customer@12345';
const TECH_PASSWORD = 'Tech@12345';
const MAIN_SEED_ACCOUNTS = ['admin@solarcare.test', 'ali.tech@solarcare.test', 'usman.tech@solarcare.test', 'customer@solarcare.test'];
const mapUrl = (text) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
const hoursAfter = (date, h) => new Date(date.getTime() + h * 3600000);

// Pakistan time: "daysAgo days before the demo day at hour:minute" (negative = after the demo day).
function pk(daysAgo, hour = 10, minute = 0) {
  const [y, m, d] = DEMO_DAY.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - daysAgo, hour - 5, minute));
}
// A moment that already happened: never later than now.
const past = (date) => new Date(Math.min(date.getTime(), Date.now() - 60000));
// "Thu, 17 Dec, 12:00" in Pakistan time.
const whenText = (date) => date.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });

// ---- Pictures (files in seed/photos, uploaded to Cloudinary solarcare/demo) ----
const PHOTOS = ['roof-panels', 'inverter-wall', 'panels-dusty', 'panel-cracked', 'receipt'];
const cloud = `https://res.cloudinary.com/${config.cloudinary.cloudName}/image/upload`;
const photo = (name) => `${cloud}/solarcare/demo/${name}.jpg`;
// The sample transfer screen with this payment's amount and reference written on it.
function receiptPhoto(amount, reference) {
  const text = (value) => encodeURIComponent(encodeURIComponent(value));
  const line = (style, value, y) => `l_text:Arial_${style}:${text(value)},co_rgb:1a2634,g_north_west,x_110,y_${y}`;
  return `${cloud}/${line('52_bold', `PKR ${amount.toLocaleString('en-US')}`, 345)}/${line('34', `Ref ${reference}`, 430)}/solarcare/demo/receipt.jpg`;
}

// Estimator inputs for an order or quote designed from monthly units.
const estimateInputs = (customer, units) => ({
  propertyType: 'house', location: `${customer.address.area}, Lahore`, roofAreaSqft: 1800, monthlyUnits: units, acs: Math.max(1, Math.round(units / 300)), fans: 5, otherAppliances: [],
});

// Creates an account, or resets the password and details of an existing demo account.
async function ensureUser(fields, password) {
  const user = (await User.findOne({ email: fields.email })) || new User(fields);
  user.set({ ...fields, isActive: true, whatsappOptOut: false, awaitingLocationFor: undefined });
  if (password) await user.setPassword(password);
  return user.save();
}

// --reset: removes the business records and demo accounts; lists the accounts it keeps.
async function resetDemoData() {
  const keep = new Map([[ChatSession, { phone: { $nin: KEEP_CHATS } }], [Notification, { to: { $nin: KEEP_CHATS } }]]);
  for (const Model of [Order, Ticket, Appointment, Review, Quote, Warranty, ChatSession, Notification, StockMovement, InventorySupplier, Counter]) {
    const { deletedCount } = await Model.deleteMany(keep.get(Model) || {});
    console.log(`  cleared ${Model.modelName}: ${deletedCount}`);
  }
  await User.deleteMany({
    email: { $nin: MAIN_SEED_ACCOUNTS },
    $or: [{ email: /^syedmahmed2005\+/ }, { email: /@solarcare\.test$/ }, { email: /@whatsapp\.solarcare\.test$/ }],
  });
  const users = await User.find({}, 'email').lean();
  await TechnicianProfile.deleteMany({ user: { $nin: users.map((u) => u._id) } });
  await InventoryItem.updateMany({}, { $unset: { lowStockAlert: 1, supplier: 1 } });
  console.log(`  kept accounts: ${users.map((u) => u.email).join(', ')}`);
}

// Customers, technicians and the WhatsApp guest, by short key.
async function seedPeople() {
  const people = {};
  for (const c of CUSTOMERS) {
    const phone = c.key === 'fatima' ? WHATSAPP_PHONE : c.phone;
    people[c.key] = await ensureUser({ role: 'customer', name: c.name, email: alias(c.key), phone, address: { line1: c.line1, area: c.area, city: 'Lahore' } }, PASSWORD);
  }
  const [admin, ali, usman, ayesha] = await Promise.all(MAIN_SEED_ACCOUNTS.map((email) => User.findOne({ email })));
  const { profile, ...hassanFields } = HASSAN;
  const hassan = await ensureUser({ ...hassanFields, role: 'technician' }, TECH_PASSWORD);
  const guest = await ensureUser({ ...WHATSAPP_GUEST, role: 'customer', source: 'whatsapp', email: `wa-${WHATSAPP_GUEST.phone}@whatsapp.solarcare.test` });

  await TechnicianProfile.updateOne({ user: hassan._id }, { $setOnInsert: { user: hassan._id, ...profile } }, { upsert: true });
  await TechnicianProfile.updateMany(
    { user: { $in: [ali._id, usman._id, hassan._id] } },
    {
      $set: { ratingAvg: 0, ratingCount: 0, activeJobs: 0, leaveDays: [], availability: { workDays: [1, 2, 3, 4, 5, 6], startHour: 9, endHour: 18, maxJobsPerDay: 3 } },
      $unset: { reviewSummary: 1 },
    },
  );
  return Object.assign(people, { admin, ali, usman, ayesha, hassan, guest });
}

// What each order is for: a package, or the estimator's full-coverage design (with its quote).
async function designOrders(people, packages) {
  const designs = [];
  for (const spec of ORDERS) {
    if (!spec.units) {
      const pkg = packages[spec.pkg];
      designs.push({ pkg, price: pkg.price, components: pkg.components, system: { name: pkg.name, capacityKw: pkg.capacityKw } });
      continue;
    }
    const inputs = estimateInputs(people[spec.c], spec.units);
    const result = await estimate(inputs);
    const status = spec.stage === 'pending' ? 'payment_pending' : 'ordered';
    const quote = await Quote.create({ customer: people[spec.c]._id, inputs, result, selectedOption: 'full', status, createdAt: pk(spec.created + 1, 20) });
    const { name, capacityKw, panelCount, panelWatts, inverters, inverterLabel, breakdown, components, price } = result.options[0];
    designs.push({ quote, price, components, system: { name, capacityKw, custom: true, panelCount, panelWatts, inverters, inverterLabel, breakdown, components } });
  }
  return designs;
}

// Opening stock = what should be left + the parts used or reserved by the orders.
async function setOpeningStock(designs, adminId) {
  const opening = { ...AVAILABLE_AFTER };
  ORDERS.forEach((spec, i) => {
    if (spec.tech) for (const part of designs[i].components) opening[part.sku] += part.quantity;
  });
  const suppliers = await InventorySupplier.create(SUPPLIERS);
  for (const [sku, quantity] of Object.entries(opening)) {
    const supplier = suppliers[/^(INV|BAT)/.test(sku) ? 1 : 0];
    const item = await InventoryItem.findOneAndUpdate({ sku }, { $set: { quantity, reserved: 0, supplier: supplier._id } }, { returnDocument: 'after' });
    if (!item) throw new Error(`Inventory item ${sku} is missing. Run \`npm run seed\` first.`);
    await StockMovement.create({ item: item._id, sku, type: 'initial', quantityChange: quantity, quantityAfter: quantity, reservedAfter: 0, reason: 'Opening stock', by: adminId, createdAt: pk(330) });
  }
}

// Fills the payment fields, history and review queue for an order's stage.
// Returns when the required advance was verified (null = not yet).
function applyPayment(order, spec, index, admin) {
  const total = order.totalAmount;
  const advance = order.advanceAmount;
  const auto = index % 2 === 0; // half are matched with the bank email, half approved by the admin
  let received = 0;

  const submit = (amount, at) => {
    const reference = `MZN${7340000 + index * 137 + order.paymentHistory.length}`;
    const proof = { reference, amount, proofUrl: receiptPhoto(amount, reference) };
    order.paymentHistory.push({ action: 'submitted', ...proof, by: order.customer, at });
    return proof;
  };
  const payAndVerify = (amount, at) => {
    const proof = submit(amount, at);
    const verifiedAt = hoursAfter(at, auto ? 0.05 : 1);
    const by = auto ? undefined : admin._id;
    received += amount;
    order.paymentHistory.push({
      action: 'verified', ...proof, by, at: verifiedAt, receivedTotal: received, remainingAmount: total - received,
      note: auto ? 'Auto-verified from a unique recent Meezan credit email' : 'Approved by admin',
    });
    order.set('payment', {
      ...proof, receivedAmount: received, submittedAt: at, verifiedAt, verifiedBy: by, receiptNo: `RC-${order.orderId.slice(3)}`,
      status: received >= total ? 'fully_paid' : received >= advance ? 'verified' : 'partially_paid',
      verification: { method: auto ? 'gmail_meezan' : 'admin', outcome: auto ? 'matched' : 'no_match', attempts: auto ? 1 : 2, checkedAt: verifiedAt },
    });
    return verifiedAt;
  };

  const firstPaymentAt = hoursAfter(order.createdAt, 3);
  if (spec.stage === 'pending') return null;
  if (spec.stage === 'partially_paid') {
    payAndVerify(Math.round(advance * 0.6), firstPaymentAt);
    return null;
  }
  if (spec.stage === 'proof_submitted' || spec.stage === 'rejected') {
    // The bank email was not found twice, so the proof went to the admin review queue.
    const proof = submit(advance, firstPaymentAt);
    const review = { ...proof, submittedAt: firstPaymentAt, status: 'pending', verification: { outcome: 'no_match', attempts: 2, checkedAt: hoursAfter(firstPaymentAt, 0.1) } };
    if (spec.stage === 'rejected') {
      const rejectReason = 'The amount did not arrive in our account. Please check the transfer and upload the correct receipt.';
      const at = hoursAfter(firstPaymentAt, 5);
      Object.assign(review, { status: 'rejected', reviewedBy: admin._id, reviewedAt: at, rejectReason });
      order.set('payment', { status: 'rejected', receivedAmount: 0, rejectReason, rejectedAt: at });
      order.paymentHistory.push({ action: 'rejected', ...proof, note: rejectReason, by: admin._id, at });
    }
    order.paymentReviews.push(review);
    return null;
  }
  const verifiedAt = payAndVerify(advance, firstPaymentAt);
  if (spec.full) payAndVerify(total - advance, pk(spec.install - 2, 15));
  return verifiedAt;
}

// Installation visit of an order, its stock and, when completed, the receipt and warranty.
async function addInstallation({ order, spec, design, people, verifiedAt, warrantyYears }) {
  const tech = people[spec.tech];
  const start = pk(spec.install, spec.install > 0 ? 10 : 9);
  const started = spec.stage !== 'scheduled';
  const done = spec.stage === 'completed';
  const startedAt = past(start);
  const finishedAt = hoursAfter(start, 5.5);
  const bookedAt = hoursAfter(verifiedAt, 0.1);

  const reservedItems = await InventoryItem.reserveForOrder(design.components, order, people.admin._id);
  const job = new Appointment({
    type: 'installation', order: order._id, technician: tech._id, customer: order.customer, scheduledAt: start, durationHours: 6, status: spec.stage, createdAt: bookedAt,
    location: { address: `${order.address.line1}, ${order.address.area}, Lahore`, mapUrl: order.address.mapUrl },
    equipment: reservedItems.map((item) => `${item.quantity} × ${item.name}`),
    notes: 'Automatically scheduled after advance payment verification',
    reminderSent: started, etaSent: started, statusHistory: [{ status: 'scheduled', at: bookedAt }],
  });
  const installation = { technician: tech._id, appointment: job._id, scheduledAt: start, schedulingMethod: 'automatic', reservedItems };
  order.status = spec.stage;
  order.statusHistory.push({ status: 'scheduled', note: `Automatically assigned ${tech.name}`, at: bookedAt });

  if (started) {
    job.startedAt = startedAt;
    job.statusHistory.push({ status: 'in_progress', by: tech._id, at: startedAt });
    order.statusHistory.push({ status: 'in_progress', note: `Installation started by ${tech.name}`, by: tech._id, at: startedAt });
  }
  if (!done) await TechnicianProfile.updateOne({ user: tech._id }, { $inc: { activeJobs: 1 } });
  if (spec.stage === 'in_progress') {
    job.workNotes = [{ text: 'Structure fixed on the roof, panels going up.', by: tech._id, at: startedAt }];
    job.photos = [photo('roof-panels')];
    installation.photos = job.photos;
    job.overdueAlertedAt = hoursAfter(start, 6); // no overdue alert while the job is shown on the demo day
  }

  if (done) {
    const photos = [photo('roof-panels'), photo('inverter-wall')];
    const notes = 'Panels mounted, DC and AC wiring tested, inverter commissioned and the monitoring app shown to the customer.';
    job.set({ completedAt: finishedAt, photos, workNotes: [{ text: notes, by: tech._id, at: finishedAt }], ratingRequestSentAt: hoursAfter(finishedAt, 2) });
    job.statusHistory.push({ status: 'completed', by: tech._id, at: finishedAt });
    await InventoryItem.consumeForOrder(reservedItems, order, tech._id);
    Object.assign(installation, { completedAt: finishedAt, photos, notes, receiptNo: `IR-${order.orderId.slice(3)}` });
    order.statusHistory.push({ status: 'completed', note: `Installation completed by ${tech.name}`, by: tech._id, at: finishedAt });

    const years = spec.oneYearWarranty ? { panels: 1, inverter: 1, battery: 1, installation: 1 } : warrantyYears;
    const warranty = await Warranty.activateForOrder({ _id: order._id, customer: order.customer, system: design.system, package: design.pkg }, finishedAt, years);
    warranty.remindersSent = ['maintenance:1']; // the first half-year reminder already went out
    await warranty.save();
    order.warranty = warranty._id;
  }
  order.installation = installation;
  await job.save();
  // Stock log entries get the dates of the real events.
  await StockMovement.collection.updateMany({ order: order._id, type: 'reservation' }, { $set: { createdAt: bookedAt } });
  await StockMovement.collection.updateMany({ order: order._id, type: 'consumption' }, { $set: { createdAt: finishedAt } });
  return job;
}

// Orders with payment, installation, stock and warranty, in the same order as ORDERS.
async function seedOrders(people, designs, warrantyYears) {
  const orders = [];
  for (const [i, spec] of ORDERS.entries()) {
    const customer = people[spec.c];
    const design = designs[i];
    const createdAt = pk(spec.created, 10 + (i % 6), 10 * (i % 5));
    const address = { line1: spec.line1 || customer.address.line1, area: customer.address.area, city: 'Lahore' };
    address.mapUrl = mapUrl(`${address.line1}, ${address.area}, Lahore`);
    const order = new Order({
      customer: customer._id, package: design.pkg?._id, quote: design.quote?._id, system: design.system, address, createdAt,
      preferredDate: pk(spec.install ?? spec.created - 8, 12), totalAmount: design.price, advancePercent: 25,
      paymentDueDate: spec.due === undefined ? undefined : pk(spec.due, 12),
      statusHistory: [{ status: 'pending', note: 'Awaiting verified advance payment', at: createdAt }],
    });
    await order.validate(); // assigns the order ID and the advance amount
    const verifiedAt = applyPayment(order, spec, i, people.admin);
    if (verifiedAt) {
      order.status = 'payment_verified';
      order.statusHistory.push({ status: 'payment_verified', note: 'Required advance received', at: verifiedAt });
    }
    const job = spec.tech ? await addInstallation({ order, spec, design, people, verifiedAt, warrantyYears }) : null;
    await order.save();
    if (design.quote) await Quote.updateOne({ _id: design.quote._id }, { $set: { order: order._id } });
    if (spec.stars) await addReview({ job, ...spec });
    orders.push(order);
  }
  return orders;
}

// One review of a completed job: stars as given, sentiment from the stars.
function addReview({ job, ticket, stars, text, themes, source = 'web' }) {
  return Review.create({
    customer: job.customer, technician: job.technician, appointment: job._id, jobType: job.type, order: job.order, ticket: ticket?._id, stars, text, themes, source,
    sentiment: stars >= 4 ? 'positive' : stars === 3 ? 'neutral' : 'negative', analyzedBy: 'keywords', createdAt: past(hoursAfter(job.completedAt, 20)),
  });
}

// Tickets with their messages, history and service visits.
async function seedTickets(people, orders) {
  for (const spec of TICKETS) {
    const customer = people[spec.c];
    const order = orders[ORDERS.findIndex((o) => o.c === spec.c && o.stage === 'completed')];
    const createdAt = past(pk(spec.created, spec.hour || 9, 20));
    const ticket = new Ticket({
      customer: customer._id, order: order?._id, address: order ? undefined : customer.address, category: spec.category, description: spec.description,
      photos: (spec.photos || []).map(photo), source: spec.source || 'web', status: spec.status, createdAt,
      priority: spec.safety ? 'high' : 'normal', safetyRelated: Boolean(spec.safety), safetyReason: spec.safety, requiresVisit: Boolean(spec.safety),
      classifiedBy: 'gemini', aiSummary: spec.summary, aiSuggestedCategory: spec.category, attemptedSteps: spec.steps, escalationReason: spec.escalation,
      warranty: await warrantyCheck(order, spec.category),
      messages: [{ from: 'customer', by: customer._id, text: spec.description, at: createdAt }],
      history: [{ status: 'open', note: 'Ticket created', by: customer._id, at: createdAt }],
    });
    await ticket.validate(); // assigns the ticket ID
    if (spec.safety) ticket.messages.push({ from: 'system', text: `Safety advice: ${SAFETY_ADVICE.join(' ')}`, at: createdAt });
    if (spec.reply) {
      const at = hoursAfter(createdAt, 5);
      ticket.messages.push({ from: 'admin', by: people.admin._id, text: spec.reply, at });
      ticket.history.push({ status: 'in_review', note: 'Support is checking the request', by: people.admin._id, at });
      ticket.overdueAlertedAt = new Date(Math.max(pk(0, 8), Date.now())); // shown as overdue, but no alert message in the next 12 hours
    }
    if (spec.linked) {
      const at = past(hoursAfter(createdAt, 8));
      ticket.linkedReports.push({ description: spec.linked, source: 'web', reason: `Same order and category as ${ticket.ticketId}, reported in the last 7 days`, at });
      ticket.messages.push({ from: 'customer', by: customer._id, text: `(Reported again) ${spec.linked}`, at });
    }
    if (spec.visit) await addVisit({ ticket, spec, order, customer, people, createdAt });
    await ticket.save();
  }
}

// The service visit of a ticket; one with `work` is completed, resolves the ticket and adds a service record.
async function addVisit({ ticket, spec, order, customer, people, createdAt }) {
  const { visit } = spec;
  const tech = people[visit.tech];
  const start = pk(visit.day, visit.hour);
  const done = Boolean(visit.work);
  const bookedAt = hoursAfter(createdAt, visit.auto ? 0.05 : 1);
  const address = order?.address || customer.address;
  const addressText = [address.line1, address.area, address.city].join(', ');
  const job = new Appointment({
    type: 'service', ticket: ticket._id, order: order?._id, technician: tech._id, customer: customer._id, scheduledAt: start, durationHours: 3, createdAt: bookedAt,
    status: done ? 'completed' : 'scheduled', reminderSent: done, etaSent: done,
    location: { address: addressText, mapUrl: address.mapUrl || mapUrl(addressText) },
    equipment: order ? [order.system.name] : [],
    notes: visit.auto ? 'Booked automatically for a safety ticket' : undefined,
    statusHistory: [{ status: 'scheduled', at: bookedAt }],
    overdueAlertedAt: visit.day === 0 ? start : undefined, // no overdue alert on the demo day
  });
  const how = visit.auto ? 'booked automatically' : 'scheduled';
  ticket.set({ assignedTechnician: tech._id, appointment: job._id, visitConfirmation: { status: done || spec.confirmed ? 'confirmed' : 'pending', at: bookedAt } });
  ticket.history.push({ status: 'visit_scheduled', note: `Visit ${how}: ${tech.name} on ${whenText(start)}`, at: bookedAt });
  ticket.messages.push({ from: 'system', text: `A technician visit is ${how}: ${tech.name} on ${whenText(start)}.`, at: bookedAt });

  if (!done) {
    await job.save();
    await TechnicianProfile.updateOne({ user: tech._id }, { $inc: { activeJobs: 1 } });
    return;
  }
  const finishedAt = hoursAfter(start, 2);
  const photos = visit.photos.map(photo);
  job.set({ startedAt: start, completedAt: finishedAt, photos, workNotes: [{ text: visit.work, by: tech._id, at: finishedAt }], ratingRequestSentAt: hoursAfter(finishedAt, 2) });
  job.statusHistory.push({ status: 'in_progress', by: tech._id, at: start }, { status: 'completed', by: tech._id, at: finishedAt });
  await job.save();
  ticket.resolvedAt = finishedAt;
  ticket.history.push({ status: 'resolved', note: visit.work, by: tech._id, at: finishedAt });
  ticket.messages.push({ from: 'technician', by: tech._id, text: visit.work, at: finishedAt });
  if (spec.status === 'closed') {
    ticket.closedAt = hoursAfter(finishedAt, 24);
    ticket.history.push({ status: 'closed', note: 'Customer confirmed the problem is solved', by: customer._id, at: ticket.closedAt });
  }
  const record = { date: finishedAt, ticket: ticket._id, ticketId: ticket.ticketId, appointment: job._id, technician: tech._id, technicianName: tech.name, problem: CATEGORY_LABELS[ticket.category], workDone: visit.work, photos };
  await Order.updateOne({ _id: order._id }, { $push: { serviceHistory: record } });
  if (spec.review) await addReview({ job, ticket, ...spec.review });
}

// Average rating of every technician, from the seeded reviews.
async function updateRatings() {
  const ratings = await Review.aggregate([{ $group: { _id: '$technician', avg: { $avg: '$stars' }, count: { $sum: 1 } } }]);
  for (const r of ratings) await TechnicianProfile.updateOne({ user: r._id }, { $set: { ratingAvg: Math.round(r.avg * 100) / 100, ratingCount: r.count } });
}

// Saved estimates that are not ordered yet.
async function seedSavedQuotes(people) {
  for (const [key, units, day] of SAVED_QUOTES) {
    const inputs = estimateInputs(people[key], units);
    await Quote.create({ customer: people[key]._id, inputs, result: await estimate(inputs), selectedOption: 'full', status: 'saved', createdAt: pk(day, 17) });
  }
}

// Bell notifications for the admin and the technicians, matching the open work above.
async function seedNotifications(people, orders) {
  const add = (user, type, title, text, link, createdAt) => Notification.create({ user, channel: 'in_app', type, text, payload: { title, link }, status: 'sent', createdAt });
  const proof = orders[ORDERS.findIndex((o) => o.stage === 'proof_submitted')];
  const waiting = orders[ORDERS.findIndex((o) => o.stage === 'payment_verified')];
  await add(people.admin._id, 'payment_review_required', 'Payment needs review', `${proof.orderId}: ${people.hira.name} submitted PKR ${proof.advanceAmount.toLocaleString('en-US')}.`, `/admin/orders/${proof.orderId}`, hoursAfter(proof.createdAt, 3.2));
  await add(people.admin._id, 'automatic_scheduling_failed', 'Automatic scheduling needs attention', `${waiting.orderId}: Stock is unavailable: Hybrid inverter 10 kW (short 1 pcs)`, `/admin/orders/${waiting.orderId}`, hoursAfter(waiting.createdAt, 4));
  const jobs = await Appointment.find({ status: { $in: ['scheduled', 'in_progress'] } }).populate('ticket', 'ticketId').populate('order', 'orderId');
  for (const job of jobs) {
    const [type, title] = job.type === 'service' ? ['service_visit_assigned', 'New service visit assigned'] : ['installation_assigned', 'New installation assigned'];
    await add(job.technician, type, title, `${job.ticket?.ticketId || job.order.orderId} · ${whenText(job.scheduledAt)}`, `/technician/jobs/${job._id}`, job.createdAt);
  }
}

// Runs the whole demo seed.
async function seedDemo() {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(DEMO_DAY)) throw new Error('--day must look like 2026-12-17');
  if (!/^923\d{9}$/.test(WHATSAPP_PHONE)) throw new Error('--whatsapp must look like 923XXXXXXXXX');
  await connectDB();
  const packages = Object.fromEntries((await Package.find()).map((p) => [p.name, p]));
  if (!(await User.exists({ email: MAIN_SEED_ACCOUNTS[0] })) || !Object.keys(packages).length) throw new Error('Run `npm run seed` first.');
  if (!RESET && (await Order.exists({}))) throw new Error('Orders already exist. Use --reset to replace all demo data (take a backup first).');

  // Upload the pictures first: if Cloudinary is down, nothing has been deleted yet.
  for (const name of PHOTOS) {
    await uploadBuffer(await readFile(new URL(`./photos/${name}.jpg`, import.meta.url)), { folder: 'solarcare/demo', public_id: name, overwrite: true });
  }
  if (RESET) await resetDemoData();

  const { warrantyYears } = await Setting.getMany(['warrantyYears']);
  const people = await seedPeople();
  const designs = await designOrders(people, packages);
  await setOpeningStock(designs, people.admin._id);
  const orders = await seedOrders(people, designs, warrantyYears);
  await seedTickets(people, orders);
  await updateRatings();
  await seedSavedQuotes(people);
  await seedNotifications(people, orders);

  console.log(`\nDemo data for ${DEMO_DAY}: ${ORDERS.length} orders, ${TICKETS.length} tickets, ${await Review.countDocuments()} reviews, ${await Warranty.countDocuments()} warranties, ${await Quote.countDocuments()} quotes.`);
  console.log(`Customers: ${CUSTOMERS.map((c) => alias(c.key)).join(', ')} (password ${PASSWORD})`);
}

seedDemo()
  .catch((err) => {
    console.error('Demo seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
