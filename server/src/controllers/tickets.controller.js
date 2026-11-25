// Tickets module controller. Customer interface: create complaints (with photos), list, view
// (status timeline, replies, warranty, safety advice) and reply. Admin interface: list with
// filters (status, priority, safety, overdue), view, reply, change status and schedule a service
// visit with the scheduling engine. Internal (n8n): overdue tickets. Creating a ticket (duplicate
// check, Gemini classification, emails) lives in services/tickets.js so the chatbot can reuse it.
import Ticket, { AWAITING_ACTION_STATUSES, TICKET_STATUSES, isTicketOverdue } from '../models/Ticket.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Appointment from '../models/Appointment.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Setting from '../models/Setting.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex, pkDateString, runInBackground } from '../utils/helpers.js';
import { uploadBuffer } from '../config/cloudinary.js';
import { createTicket, warrantyCheck, CATEGORY_LABELS, SAFETY_ADVICE } from '../services/tickets.js';
import { suggestTechnicians, checkSlotFree, SERVICE_VISIT_HOURS } from '../services/scheduling.js';
import { notifyVisitScheduled, notifyTicketResolved } from '../services/notify.js';

const ACTIVE_VISIT_STATUSES = ['scheduled', 'en_route', 'in_progress'];
// Which statuses the admin may move a ticket to (visit_scheduled is set by booking a visit).
const ADMIN_TRANSITIONS = {
  open: ['in_review', 'resolved'],
  in_review: ['resolved'],
  visit_scheduled: ['resolved'],
  resolved: ['closed', 'in_review'],
  closed: [],
};
// Technician skills a service visit needs, per complaint category.
const VISIT_SKILLS = {
  no_power: { required: ['maintenance'], preferred: ['inverter', 'wiring', 'battery'] },
  low_output: { required: ['maintenance'], preferred: ['inverter', 'installation'] },
  inverter_error: { required: ['inverter'], preferred: ['maintenance', 'wiring'] },
  panel_damage: { required: ['installation'], preferred: ['maintenance'] },
  wiring: { required: ['wiring'], preferred: ['maintenance', 'inverter'] },
  billing: { required: ['net-metering'], preferred: ['maintenance'] },
  other: { required: ['maintenance'], preferred: ['inverter', 'wiring'] },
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

// Marks a ticket resolved with a note and emails the customer (also used when a visit is completed).
export async function resolveTicket(ticket, { note, by, from = 'admin' }) {
  const now = new Date();
  ticket.set({ status: 'resolved', resolvedAt: now });
  ticket.history.push({ status: 'resolved', note, by, at: now });
  ticket.messages.push({ from, by, text: `Resolved: ${note}`, at: now });
  await ticket.save();
  const customer = await User.findById(ticket.customer, 'name email');
  runInBackground(notifyTicketResolved({ ticket, customer, resolution: note, categoryLabel: CATEGORY_LABELS[ticket.category] }), 'ticket_resolved email');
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
  const order = await Order.findById(ticket.order, 'address preferredDate').lean();
  const preferredYmd = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : pkDateString(1);
  const suggestions = await suggestTechnicians(order, null, { hours: SERVICE_VISIT_HOURS, skills: VISIT_SKILLS[ticket.category], preferredYmd });
  res.json({ success: true, suggestions, durationHours: SERVICE_VISIT_HOURS, skills: VISIT_SKILLS[ticket.category] });
}

// POST /api/admin/tickets/:ticketId/visit — books a service visit (appointment) and emails both sides.
export async function scheduleVisit(req, res) {
  const ticket = await findTicket(req.params.ticketId);
  if (!['open', 'in_review'].includes(ticket.status)) throw ApiError.conflict('A visit can only be scheduled for an open ticket or one in review');

  const { technicianId, scheduledAt, notes } = req.body;
  const technician = await User.findOne({ _id: technicianId, role: 'technician', isActive: true });
  if (!technician) throw ApiError.badRequest('Choose an active technician', [{ field: 'technicianId', message: 'Choose an active technician' }]);
  const start = new Date(scheduledAt);
  if (start <= new Date()) throw ApiError.badRequest('The visit time must be in the future', [{ field: 'scheduledAt', message: 'Choose a future date and time' }]);
  const slotProblem = await checkSlotFree(technician._id, start, SERVICE_VISIT_HOURS);
  if (slotProblem) throw ApiError.conflict(slotProblem, [{ field: 'scheduledAt', message: slotProblem }]);

  const order = await Order.findById(ticket.order).populate('package', 'name');
  const customer = await User.findById(ticket.customer, 'name email phone');
  const addressText = [order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ');
  const appointment = await Appointment.create({
    type: 'service',
    ticket: ticket._id,
    order: order._id,
    technician: technician._id,
    customer: customer._id,
    scheduledAt: start,
    durationHours: SERVICE_VISIT_HOURS,
    location: {
      address: addressText,
      mapUrl: order.address?.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`,
    },
    equipment: [order.system?.name || order.package?.name].filter(Boolean),
    notes,
    statusHistory: [{ status: 'scheduled', by: req.user._id }],
  });
  await TechnicianProfile.updateOne({ user: technician._id }, { $inc: { activeJobs: 1 } });

  const when = start.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
  ticket.set({ status: 'visit_scheduled', assignedTechnician: technician._id, appointment: appointment._id });
  ticket.history.push({ status: 'visit_scheduled', note: `Visit with ${technician.name} on ${when}`, by: req.user._id });
  ticket.messages.push({ from: 'system', text: `A technician visit is scheduled: ${technician.name} on ${when}.` });
  await ticket.save();

  runInBackground(
    notifyVisitScheduled({ ticket, customer, order, technician, appointment, categoryLabel: CATEGORY_LABELS[ticket.category] }),
    'visit_scheduled emails',
  );
  res.status(201).json({ success: true, appointment, status: ticket.status });
}

// =====================================================================
// Internal (n8n)
// =====================================================================

// GET /api/internal/tickets/overdue — tickets still open / in review after ticketOverdueHours,
// with what an alert message needs. n8n decides when and how to alert.
export async function listOverdueTickets(req, res) {
  const hours = await overdueHours();
  const tickets = await Ticket.find({ status: { $in: AWAITING_ACTION_STATUSES }, createdAt: { $lt: new Date(Date.now() - hours * 3600000) } })
    .sort({ priority: 1, createdAt: 1 })
    .populate('customer', 'name phone email')
    .populate('order', 'orderId')
    .lean();
  const now = Date.now();
  res.json({
    success: true,
    overdueHours: hours,
    count: tickets.length,
    tickets: tickets.map((t) => ({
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
    })),
  });
}
