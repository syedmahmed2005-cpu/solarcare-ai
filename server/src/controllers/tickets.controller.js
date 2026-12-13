// Tickets module controller. Customer interface: create complaints (with photos), list, view
// (status timeline, replies, warranty, safety advice), reply, and confirm the visit or ask for
// another time. Admin interface: list with filters (status, priority, safety, overdue), view,
// reply, change status, and book or move a service visit with the scheduling engine.
// Internal (n8n): overdue tickets. Creating a ticket (duplicate check, Gemini classification,
// automatic visit booking, emails) lives in services/tickets.js so the chatbot can reuse it.
import Ticket, { AWAITING_ACTION_STATUSES, TICKET_STATUSES, isTicketOverdue } from '../models/Ticket.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Appointment from '../models/Appointment.js';
import Setting from '../models/Setting.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex, pkDateString, runInBackground, requestNow, ALERT_REPEAT_HOURS } from '../utils/helpers.js';
import { config } from '../config/env.js';
import { uploadBuffer } from '../config/cloudinary.js';
import {
  createTicket,
  warrantyCheck,
  bookServiceVisit,
  scheduleCustomerRequestedVisit,
  CATEGORY_LABELS,
  SAFETY_ADVICE,
  VISIT_SKILLS,
} from '../services/tickets.js';
import { suggestTechnicians, SERVICE_VISIT_HOURS } from '../services/scheduling.js';
import { notifyTicketResolved, notifyVisitChangeRequested } from '../services/notify.js';
import { emitTicketResolved, staffNumbers } from '../services/events.js';
import { walletSummary } from '../services/wallet.js';

const ACTIVE_VISIT_STATUSES = ['scheduled', 'en_route', 'in_progress'];
// Which statuses the admin may move a ticket to (visit_scheduled is set by booking a visit).
const ADMIN_TRANSITIONS = {
  open: ['in_review', 'resolved'],
  in_review: ['resolved'],
  visit_scheduled: ['resolved'],
  resolved: ['closed', 'in_review'],
  closed: [],
};

// Checks the "TK-2026-0001" format of a ticket ID from the URL.
function readTicketId(param) {
  const ticketId = String(param || '').toUpperCase();
  if (!/^TK-\d{4}-\d{4,}$/.test(ticketId)) throw ApiError.notFound('Ticket not found');
  return ticketId;
}

// Overdue limit in hours from the settings.
async function overdueHours() {
  const { ticketOverdueHours } = await Setting.getMany(['ticketOverdueHours']);
  return Number(ticketOverdueHours) || 48;
}

// Adds the overdue flag and the category label to a ticket for the API response.
function withFlags(ticket, hours) {
  const plain = typeof ticket.toObject === 'function' ? ticket.toObject() : ticket;
  return { ...plain, overdue: isTicketOverdue(plain, hours), categoryLabel: CATEGORY_LABELS[plain.category] };
}

// Uploads complaint photos to Cloudinary and returns their URLs.
async function uploadTicketPhotos(files = [], label) {
  const urls = [];
  for (const [i, file] of files.entries()) {
    const upload = await uploadBuffer(file.buffer, { folder: 'solarcare/ticket-photos', public_id: `${label}-${Date.now()}-${i}` });
    urls.push(upload.secure_url);
  }
  return urls;
}

const TICKET_POPULATE = [
  { path: 'order', select: 'orderId status system package address installation.completedAt', populate: { path: 'package', select: 'name capacityKw' } },
  { path: 'assignedTechnician', select: 'name phone' },
  { path: 'appointment', select: 'scheduledAt status durationHours completedAt' },
  { path: 'messages.by', select: 'name role' },
  { path: 'history.by', select: 'name role' },
];

// =====================================================================
// Customer interface
// =====================================================================

// Finds one of the logged-in customer's tickets.
async function findMyTicket(req) {
  const ticket = await Ticket.findOne({ ticketId: readTicketId(req.params.ticketId), customer: req.user._id });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
}

// What the customer sees (internal AI fields are left out).
function customerView(ticket, hours) {
  const { aiSummary, aiSuggestedCategory, classifiedBy, escalationReason, ...rest } = withFlags(ticket, hours);
  return { ...rest, safetyAdvice: rest.safetyRelated ? SAFETY_ADVICE : [] };
}

// POST /api/customer/tickets — new complaint, or linked to an open duplicate.
export async function createMyTicket(req, res) {
  const { orderId, category, description } = req.body;
  // Refuse before uploading photos; createTicket repeats this centrally for bot/WhatsApp paths.
  const customerOrders = await Order.find({ customer: req.user._id, status: { $ne: 'cancelled' } }, 'orderId status totalAmount advanceAmount payment').lean();
  const wallet = walletSummary(customerOrders);
  if (!wallet.settled) {
    throw ApiError.forbidden(`Please clear your wallet balance of PKR ${Math.round(wallet.totalRemaining).toLocaleString('en-PK')} before submitting a complaint.`);
  }
  const photos = await uploadTicketPhotos(req.files, `customer-${req.user._id}`);
  const { ticket, duplicate, reason } = await createTicket({ customerId: req.user._id, orderId, category, description, photos, source: 'web' });
  await ticket.populate(TICKET_POPULATE);
  const view = customerView(ticket, await overdueHours());
  res.status(duplicate ? 200 : 201).json({
    success: true,
    duplicate,
    message: duplicate
      ? `You already have an open ticket for this problem (${ticket.ticketId}). We added your new report to it instead of opening a new one.`
      : `Ticket ${ticket.ticketId} created.`,
    reason,
    ticket: view,
  });
}

// GET /api/customer/tickets — the customer's tickets, newest first.
export async function listMyTickets(req, res) {
  const [tickets, hours] = await Promise.all([
    Ticket.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('order', 'orderId').lean(),
    overdueHours(),
  ]);
  res.json({ success: true, tickets: tickets.map((t) => customerView(t, hours)) });
}

// GET /api/customer/tickets/:ticketId — one ticket with timeline, replies and the current warranty.
export async function getMyTicket(req, res) {
  const ticket = await findMyTicket(req);
  await ticket.populate(TICKET_POPULATE);
  const warranty = await warrantyCheck(ticket.order, ticket.category);
  res.json({ success: true, ticket: { ...customerView(ticket, await overdueHours()), warranty } });
}

// POST /api/customer/tickets/:ticketId/replies — customer reply; reopens a resolved ticket.
export async function replyToMyTicket(req, res) {
  const ticket = await findMyTicket(req);
  if (ticket.status === 'closed') throw ApiError.conflict('This ticket is closed. Please open a new ticket if the problem is back.');
  ticket.messages.push({ from: 'customer', by: req.user._id, text: req.body.text });
  if (ticket.status === 'resolved') {
    ticket.status = 'in_review';
    ticket.history.push({ status: 'in_review', note: 'Reopened by the customer', by: req.user._id });
  }
  await ticket.save();
  await ticket.populate(TICKET_POPULATE);
  res.status(201).json({ success: true, ticket: customerView(ticket, await overdueHours()) });
}

// True when the ticket's booked visit is still waiting for the customer's answer.
export const visitAwaitsAnswer = (ticket, visit) => ticket.status === 'visit_scheduled' && visit?.status === 'scheduled';

// Saves the customer's answer to a booked visit (portal or WhatsApp): confirm it, or ask for
// another time (the admin is emailed and can move it). The caller checks visitAwaitsAnswer first.
export async function recordVisitResponse({ ticket, visit, customer, response, note = '', channel = 'portal' }) {
  const now = new Date();
  const via = channel === 'whatsapp' ? ' (WhatsApp)' : '';
  if (response === 'confirm') {
    ticket.visitConfirmation = { status: 'confirmed', at: now };
    ticket.messages.push({ from: 'customer', by: customer._id, text: `I confirm the visit time.${via}`, at: now });
    ticket.history.push({ status: 'visit_scheduled', note: `Customer confirmed the visit time${via}`, by: customer._id, at: now });
  } else {
    ticket.visitConfirmation = { status: 'change_requested', note, at: now };
    ticket.messages.push({ from: 'customer', by: customer._id, text: `Please change the visit time. ${note}${via}`, at: now });
    ticket.history.push({ status: 'visit_scheduled', note: `Customer asked for another time${via}`, by: customer._id, at: now });
  }
  await ticket.save();
  if (response !== 'confirm') {
    runInBackground(notifyVisitChangeRequested({ ticket, customer, scheduledAt: visit.scheduledAt, note }), 'visit_change_requested email');
  }
}

// POST /api/customer/tickets/:ticketId/visit-response — confirm the booked visit, or ask for
// another time (the admin is emailed and can move it).
export async function respondToVisit(req, res) {
  const ticket = await findMyTicket(req);
  const visit = ticket.appointment ? await Appointment.findById(ticket.appointment, 'status scheduledAt') : null;
  if (!visitAwaitsAnswer(ticket, visit)) throw ApiError.conflict('There is no booked visit waiting for your answer');
  const { response, note } = req.body;
  await recordVisitResponse({ ticket, visit, customer: req.user, response, note });
  await ticket.populate(TICKET_POPULATE);
  res.json({ success: true, ticket: customerView(ticket, await overdueHours()) });
}

// POST /api/customer/tickets/:ticketId/visit-schedule — automatically assigns a qualified
// technician on the exact date and time window selected by the customer, or rejects it at once.
export async function requestVisitSchedule(req, res) {
  const ticket = await findMyTicket(req);
  const { date, window } = req.body;
  const { appointment, technician, moved } = await scheduleCustomerRequestedVisit({ ticket, preferredYmd: date, window });
  await ticket.populate(TICKET_POPULATE);
  res.json({
    success: true,
    message: `${moved ? 'Visit changed' : 'Visit scheduled'} for ${new Date(appointment.scheduledAt).toLocaleString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Karachi',
    })} with ${technician.name}.`,
    ticket: customerView(ticket, await overdueHours()),
  });
}

// =====================================================================
// Admin interface
// =====================================================================

// Finds any ticket by its readable ID.
async function findTicket(param) {
  const ticket = await Ticket.findOne({ ticketId: readTicketId(param) });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
}

// GET /api/admin/tickets?status=&priority=&safety=1&overdue=1&q= — filtered list with counts.
export async function listTickets(req, res) {
  const { status, priority, safety, overdue, q } = req.query;
  const hours = await overdueHours();
  const filter = {};
  if (status && TICKET_STATUSES.includes(status)) filter.status = status;
  if (priority === 'high' || priority === 'normal') filter.priority = priority;
  if (safety === '1') filter.safetyRelated = true;
  if (overdue === '1') {
    filter.status = filter.status && !AWAITING_ACTION_STATUSES.includes(filter.status) ? '__none__' : filter.status || { $in: AWAITING_ACTION_STATUSES };
    filter.createdAt = { $lt: new Date(Date.now() - hours * 3600000) };
  }
  if (q && String(q).trim()) {
    const search = new RegExp(escapeRegex(String(q).trim()), 'i');
    const customers = await User.find({ role: 'customer', $or: [{ name: search }, { email: search }, { phone: search }] }, '_id').lean();
    filter.$or = [{ ticketId: search }, { customer: { $in: customers.map((c) => c._id) } }];
  }

  const [tickets, counts, overdueCount] = await Promise.all([
    Ticket.find(filter)
      .sort({ priority: 1, createdAt: -1 }) // 'high' sorts before 'normal'
      .limit(200)
      .populate('customer', 'name phone')
      .populate('order', 'orderId')
      .populate('assignedTechnician', 'name')
      .lean(),
    Ticket.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Ticket.countDocuments({ status: { $in: AWAITING_ACTION_STATUSES }, createdAt: { $lt: new Date(Date.now() - hours * 3600000) } }),
  ]);
  res.json({
    success: true,
    tickets: tickets.map((t) => withFlags(t, hours)),
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
    overdueCount,
    overdueHours: hours,
  });
}

// GET /api/admin/tickets/:ticketId — full ticket with customer, order, warranty and visit.
export async function getTicket(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  await ticket.populate([...TICKET_POPULATE, { path: 'customer', select: 'name email phone address' }]);
  const warranty = await warrantyCheck(ticket.order, ticket.category);
  res.json({
    success: true,
    ticket: { ...withFlags(ticket, await overdueHours()), warranty },
    allowedStatuses: ADMIN_TRANSITIONS[ticket.status] || [],
    visitSkills: VISIT_SKILLS[ticket.category],
    safetyAdvice: ticket.safetyRelated ? SAFETY_ADVICE : [],
  });
}

// POST /api/admin/tickets/:ticketId/replies — admin reply to the customer.
export async function replyToTicket(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  if (ticket.status === 'closed') throw ApiError.conflict('This ticket is closed');
  ticket.messages.push({ from: 'admin', by: req.user._id, text: req.body.text });
  // Replying to a new ticket means it is being looked at.
  if (ticket.status === 'open') {
    ticket.status = 'in_review';
    ticket.history.push({ status: 'in_review', note: 'Support replied', by: req.user._id });
  }
  await ticket.save();
  res.status(201).json({ success: true, messages: ticket.messages, status: ticket.status });
}

// Marks a ticket resolved with a note and emails the customer (also used when a visit is completed;
// then `photos` are the technician's visit photos and appear in the email).
export async function resolveTicket(ticket, { note, by, from = 'admin', photos = [] }) {
  const now = new Date();
  ticket.set({ status: 'resolved', resolvedAt: now });
  ticket.history.push({ status: 'resolved', note, by, at: now });
  ticket.messages.push({ from, by, text: `Resolved: ${note}`, at: now });
  await ticket.save();
  const customer = await User.findById(ticket.customer, 'name email phone');
  runInBackground(notifyTicketResolved({ ticket, customer, resolution: note, categoryLabel: CATEGORY_LABELS[ticket.category], photos }), 'ticket_resolved email');
  emitTicketResolved({ ticket, customer, resolution: note, categoryLabel: CATEGORY_LABELS[ticket.category] });
}

// PATCH /api/admin/tickets/:ticketId/status — In review, Resolved (with a note) or Closed.
export async function updateTicketStatus(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  const { status, note } = req.body;
  if (!(ADMIN_TRANSITIONS[ticket.status] || []).includes(status)) {
    throw ApiError.conflict(`A ticket that is "${ticket.status.replace('_', ' ')}" cannot be set to "${status.replace('_', ' ')}"`);
  }

  if (status === 'resolved') {
    const visit = ticket.appointment ? await Appointment.findById(ticket.appointment, 'status') : null;
    if (visit && ACTIVE_VISIT_STATUSES.includes(visit.status)) {
      throw ApiError.conflict('A technician visit is still open for this ticket. The technician resolves it when completing the visit.');
    }
    if (ticket.requiresVisit && visit?.status !== 'completed') {
      throw ApiError.conflict('This safety-related ticket needs a technician visit before it can be resolved.');
    }
    await resolveTicket(ticket, { note, by: req.user._id });
  } else {
    ticket.status = status;
    if (status === 'closed') ticket.closedAt = new Date();
    ticket.history.push({ status, note: note || (status === 'in_review' ? 'Under review' : 'Closed'), by: req.user._id });
    await ticket.save();
  }
  res.json({ success: true, status: ticket.status, allowedStatuses: ADMIN_TRANSITIONS[ticket.status] || [] });
}

// GET /api/admin/tickets/:ticketId/visit-suggestions?date=YYYY-MM-DD — technicians ranked for
// the visit (skills from the complaint category, area, availability, workload).
export async function getVisitSuggestions(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  const order = ticket.order ? await Order.findById(ticket.order, 'address preferredDate').lean() : { address: ticket.address };
  const preferredYmd = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : pkDateString(1);
  const suggestions = await suggestTechnicians(order, null, { hours: SERVICE_VISIT_HOURS, skills: VISIT_SKILLS[ticket.category], preferredYmd });
  res.json({ success: true, suggestions, durationHours: SERVICE_VISIT_HOURS, skills: VISIT_SKILLS[ticket.category] });
}

// POST /api/admin/tickets/:ticketId/visit — books a service visit, or moves the booked one
// (new time and/or technician); the customer and technician are emailed.
export async function scheduleVisit(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  if (!['open', 'in_review', 'visit_scheduled'].includes(ticket.status)) {
    throw ApiError.conflict('A visit can only be booked or moved while the ticket is open, in review or has a visit scheduled');
  }
  const { technicianId, scheduledAt, notes } = req.body;
  const technician = await User.findOne({ _id: technicianId, role: 'technician', isActive: true });
  if (!technician) throw ApiError.badRequest('Choose an active technician', [{ field: 'technicianId', message: 'Choose an active technician' }]);
  const appointment = await bookServiceVisit({ ticket, technician, start: new Date(scheduledAt), notes, byUserId: req.user._id });
  res.status(201).json({ success: true, appointment, status: ticket.status });
}

// =====================================================================
// Internal (n8n)
// =====================================================================

// One overdue ticket as n8n and the admin alert email see it.
function overdueTicketView(t, now = new Date()) {
  const base = config.clientUrl;
  return {
    id: t._id,
    ticketId: t.ticketId,
    status: t.status,
    priority: t.priority,
    safetyRelated: t.safetyRelated,
    category: CATEGORY_LABELS[t.category],
    summary: t.aiSummary || t.description.slice(0, 160),
    hoursOpen: Math.floor((now - new Date(t.createdAt)) / 3600000),
    createdAt: t.createdAt,
    customer: t.customer && { name: t.customer.name, phone: t.customer.phone, email: t.customer.email },
    orderId: t.order?.orderId,
    adminLink: `${base}/admin/tickets/${t.ticketId}`,
  };
}

// Overdue tickets (open / in review longer than ticketOverdueHours), safety first, then oldest.
export async function findOverdueTickets(now, extraFilter = {}) {
  const hours = await overdueHours();
  const tickets = await Ticket.find({ status: { $in: AWAITING_ACTION_STATUSES }, createdAt: { $lt: new Date(now.getTime() - hours * 3600000) }, ...extraFilter })
    .sort({ priority: 1, createdAt: 1 })
    .populate('customer', 'name phone email')
    .populate('order', 'orderId')
    .lean();
  return { hours, tickets: tickets.map((t) => overdueTicketView(t, now)) };
}

// Not alerted within the last ALERT_REPEAT_HOURS (n8n overdue alerts).
const alertableFilter = (now) => ({
  $or: [{ overdueAlertedAt: { $exists: false } }, { overdueAlertedAt: { $lt: new Date(now.getTime() - ALERT_REPEAT_HOURS * 3600000) } }],
});

// GET /api/internal/tickets/overdue?alertable=1&now=ISO — tickets still open / in review after
// ticketOverdueHours, with what an alert message needs. alertable=1 leaves out tickets alerted in
// the last 12 hours. Also returns the admin WhatsApp recipient.
export async function listOverdueTickets(req, res) {
  const now = requestNow(req);
  const { hours, tickets } = await findOverdueTickets(now, req.query.alertable === '1' ? alertableFilter(now) : {});
  const { admin } = await staffNumbers();
  res.json({ success: true, overdueHours: hours, alertRepeatHours: ALERT_REPEAT_HOURS, count: tickets.length, admin, tickets });
}

// POST /api/internal/tickets/overdue/alerted { ids } — n8n marks tickets as alerted (before sending);
// returns only the ids it marked, so an item is never alerted twice within 12 hours.
export async function markOverdueTicketsAlerted(req, res) {
  const now = new Date();
  const eligible = await Ticket.find({ _id: { $in: req.body.ids }, ...alertableFilter(now) }, '_id').lean();
  const ids = eligible.map((t) => t._id);
  if (ids.length) await Ticket.updateMany({ _id: { $in: ids } }, { $set: { overdueAlertedAt: now } });
  res.json({ success: true, ids, count: ids.length });
}

// Overdue tickets by id, for the admin alert email.
export async function overdueTicketsByIds(ids = []) {
  if (!ids.length) return [];
  const { tickets } = await findOverdueTickets(new Date(), { _id: { $in: ids } });
  return tickets;
}

// =====================================================================
// Internal (n8n): pending ticket follow-ups
// =====================================================================

// Follow-ups: the customer must confirm a visit time, or check that a resolved problem stays
// fixed; the admin is nudged about open / in-review tickets with no update for 24 hours.
export const TICKET_FOLLOW_UP_KINDS = ['confirm_visit', 'confirm_resolved', 'admin_stale'];
const FOLLOW_UP_REPEAT_HOURS = 24;
const MAX_FOLLOW_UPS = 3;
// How long a ticket waits before its first follow-up of each kind.
const FIRST_FOLLOW_UP_AFTER_HOURS = { confirm_visit: 6, confirm_resolved: 24, admin_stale: 24 };

// Time of the ticket's last real activity: creation, a status change or a message.
function lastActivityAt(ticket) {
  const times = [ticket.createdAt, ...(ticket.history || []).map((h) => h.at), ...(ticket.messages || []).map((m) => m.at)];
  return new Date(Math.max(...times.filter(Boolean).map((d) => new Date(d).getTime())));
}

// The follow-up a ticket is waiting for (kind + since when), or null.
function pendingFollowUp(ticket, now) {
  const visit = ticket.appointment;
  if (ticket.status === 'visit_scheduled' && ticket.visitConfirmation?.status === 'pending' && visit?.status === 'scheduled' && new Date(visit.scheduledAt) > now) {
    const booked = [...(ticket.history || [])].reverse().find((h) => h.status === 'visit_scheduled');
    return { kind: 'confirm_visit', since: new Date(booked?.at || lastActivityAt(ticket)) };
  }
  if (ticket.status === 'resolved' && ticket.resolvedAt) return { kind: 'confirm_resolved', since: new Date(ticket.resolvedAt) };
  if (AWAITING_ACTION_STATUSES.includes(ticket.status)) return { kind: 'admin_stale', since: lastActivityAt(ticket) };
  return null;
}

// The saved follow-up record for this kind and waiting period (a new period starts from zero).
const followUpEntry = (ticket, pending) =>
  (ticket.followUps || []).find((f) => f.kind === pending.kind && new Date(f.since).getTime() === pending.since.getTime());

// True when the follow-up may go now: waited long enough, fewer than 3 sent, none in the last 24 h.
function isFollowUpDue(ticket, pending, now) {
  if (!pending || now - pending.since < FIRST_FOLLOW_UP_AFTER_HOURS[pending.kind] * 3600000) return false;
  const entry = followUpEntry(ticket, pending);
  return !entry || (entry.count < MAX_FOLLOW_UPS && now - new Date(entry.lastAt) >= FOLLOW_UP_REPEAT_HOURS * 3600000);
}

// Tickets that may need a follow-up, with what the messages need.
function followUpCandidates(filter = {}) {
  return Ticket.find({ status: { $in: ['open', 'in_review', 'visit_scheduled', 'resolved'] }, ...filter })
    .sort({ priority: 1, createdAt: 1 })
    .populate('customer', 'name phone email')
    .populate('order', 'orderId')
    .populate({ path: 'appointment', select: 'scheduledAt status technician', populate: { path: 'technician', select: 'name phone' } })
    .lean();
}

// One ticket follow-up as n8n and the emails see it.
function followUpView(ticket, pending, now) {
  const base = config.clientUrl;
  const visit = ticket.appointment;
  const pk = (d, opts) => new Date(d).toLocaleString('en-GB', { ...opts, timeZone: 'Asia/Karachi' });
  return {
    id: ticket._id,
    ticketId: ticket.ticketId,
    kind: pending.kind,
    followUpNumber: (followUpEntry(ticket, pending)?.count || 0) + 1,
    status: ticket.status,
    category: CATEGORY_LABELS[ticket.category],
    safetyRelated: ticket.safetyRelated,
    orderId: ticket.order?.orderId,
    customer: ticket.customer && { name: ticket.customer.name, phone: ticket.customer.phone || null, email: ticket.customer.email },
    visit: visit && {
      dateText: pk(visit.scheduledAt, { weekday: 'short', day: 'numeric', month: 'short' }),
      time: pk(visit.scheduledAt, { hour: '2-digit', minute: '2-digit' }),
      technician: visit.technician?.name || '',
    },
    resolvedText: ticket.resolvedAt ? pk(ticket.resolvedAt, { day: 'numeric', month: 'short' }) : null,
    hoursSinceUpdate: Math.floor((now - lastActivityAt(ticket)) / 3600000),
    customerLink: `${base}/customer/tickets/${ticket.ticketId}`,
    adminLink: `${base}/admin/tickets/${ticket.ticketId}`,
  };
}

// Due follow-ups split into customer messages and the admin nudge list.
async function dueTicketFollowUps(now, filter = {}) {
  const tickets = await followUpCandidates(filter);
  const due = tickets
    .map((t) => ({ t, pending: pendingFollowUp(t, now) }))
    .filter(({ t, pending }) => t.customer && isFollowUpDue(t, pending, now))
    .map(({ t, pending }) => followUpView(t, pending, now));
  return { customer: due.filter((f) => f.kind !== 'admin_stale'), stale: due.filter((f) => f.kind === 'admin_stale') };
}

// GET /api/internal/tickets/follow-ups-due?now=ISO — customer follow-ups (confirm the visit time,
// is the resolved problem still fixed?) and stale tickets for the admin nudge.
export async function listTicketFollowUpsDue(req, res) {
  const now = requestNow(req);
  const { customer, stale } = await dueTicketFollowUps(now);
  const { admin } = await staffNumbers();
  res.json({ success: true, now, maxFollowUps: MAX_FOLLOW_UPS, repeatHours: FOLLOW_UP_REPEAT_HOURS, admin, count: customer.length + stale.length, customer, stale });
}

// POST /api/internal/tickets/follow-ups/sent?now=ISO { items: [{ id, kind }] } — n8n marks follow-ups as
// sent before sending. Each is checked again, so it is counted (and returned) only when still due.
// `now` is the same check time the due list used (the test webhook passes one; the schedule does not).
export async function markTicketFollowUpsSent(req, res) {
  const now = requestNow(req);
  const wanted = new Map(req.body.items.map((i) => [String(i.id), i.kind]));
  const tickets = await followUpCandidates({ _id: { $in: [...wanted.keys()] } });
  const marked = [];
  for (const ticket of tickets) {
    const pending = pendingFollowUp(ticket, now);
    if (!pending || pending.kind !== wanted.get(String(ticket._id)) || !isFollowUpDue(ticket, pending, now)) continue;
    const entry = followUpEntry(ticket, pending);
    const others = (ticket.followUps || []).filter((f) => f.kind !== pending.kind);
    const followUps = [...others, { kind: pending.kind, since: pending.since, count: (entry?.count || 0) + 1, lastAt: now }];
    await Ticket.updateOne({ _id: ticket._id }, { $set: { followUps } });
    marked.push({ id: ticket._id, kind: pending.kind, count: (entry?.count || 0) + 1 });
  }
  res.json({ success: true, count: marked.length, marked });
}

// Current follow-up views by ticket id (for the emails); only tickets whose follow-up is still pending.
export async function ticketFollowUpsByIds(ids = []) {
  if (!ids.length) return [];
  const now = new Date();
  const tickets = await followUpCandidates({ _id: { $in: ids } });
  return tickets
    .map((t) => ({ t, pending: pendingFollowUp(t, now) }))
    .filter(({ t, pending }) => pending && t.customer)
    .map(({ t, pending }) => ({ ...followUpView(t, pending, now), followUpNumber: followUpEntry(t, pending)?.count || 1 }));
}
