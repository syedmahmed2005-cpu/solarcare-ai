// Notifications module controller (internal, n8n): lets n8n send one of our branded Brevo
// emails by type (the backend loads the job and the recipient itself, so n8n never chooses an
// address or writes email content), and records each follow-up message's result: a failed message
// unmarks its job so the next run resends only that message.
import Appointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';
import { notifyAppointmentReminder, notifyRatingRequest, notifyOverdueAlert, notifyTicketFollowUp, notifyStaleTicketsNudge,
  notifyWarrantyExpiry, notifyMaintenanceReminder, notifyLowStockAlert, notifyDailySummary,
} from '../services/notify.js';
import { CATEGORY_LABELS } from '../services/tickets.js';
import { overdueTicketsByIds, ticketFollowUpsByIds } from './tickets.controller.js';
import { overdueJobsByIds } from './technicians.controller.js';
import { warrantyReminderForEmail } from './warranties.controller.js';
import { lowStockItemsByIds } from './inventory.controller.js';
import { buildDailySummary } from './dashboard.controller.js';


// Short name of what the job is about: the complaint for a visit, the system for an installation.
export function jobName(job) {
  if (job.type === 'service') return `${CATEGORY_LABELS[job.ticket?.category] || 'Complaint'}${job.ticket?.safetyRelated ? ' (SAFETY)' : ''}`;
  return job.order?.system?.name || job.order?.package?.name || 'Solar system';
}

// Follow-ups with per-message retries: the messages each one sends and how to unmark the job.
// The appointment reminder is email only (no WhatsApp, to keep the number's message volume low):
// the customer still gets the ETA WhatsApp and the technician the morning schedule.
export const FOLLOW_UP_KINDS = {
  reminder: { messages: ['customer_email'], set: { reminderSent: false }, unset: { reminderSentAt: 1 } },
  eta: { messages: ['customer_whatsapp'], set: { etaSent: false }, unset: { etaSentAt: 1 } },
  rating: { messages: ['customer_whatsapp', 'customer_email'], set: {}, unset: { ratingRequestSentAt: 1 } },
};
export const FOLLOW_UP_MESSAGES = ['customer_whatsapp', 'technician_whatsapp', 'customer_email'];
const MAX_FOLLOW_UP_ATTEMPTS = 3;

// GET /api/notifications — the signed-in user's newest in-app notifications.
export async function listInAppNotifications(req, res) {
  const [notifications, unread] = await Promise.all([
    Notification.find({ user: req.user._id, channel: 'in_app' }).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({ user: req.user._id, channel: 'in_app', read: false }),
  ]);
  res.json({ success: true, notifications, unread });
}

// PATCH /api/notifications/:id/read and /api/notifications/read-all.
export async function markInAppNotificationRead(req, res) {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id, channel: 'in_app' },
    { $set: { read: true } },
    { new: true },
  );
  if (!notification) throw ApiError.notFound('Notification not found');
  res.json({ success: true, notification });
}

export async function markAllInAppNotificationsRead(req, res) {
  await Notification.updateMany({ user: req.user._id, channel: 'in_app', read: false }, { $set: { read: true } });
  res.json({ success: true });
}

// Messages of one follow-up that still have to go out: never tried, or failed with attempts left.
// The mark-sent endpoints return this list as `send`, and n8n sends only those messages.
export function followUpMessagesToSend(job, kind) {
  const records = (job.followUpMessages || []).filter((m) => m.kind === kind);
  return FOLLOW_UP_KINDS[kind].messages.filter((message) => {
    const record = records.find((m) => m.message === message);
    return !record || (record.status === 'failed' && record.attempts < MAX_FOLLOW_UP_ATTEMPTS);
  });
}

// Adds one attempt to a message's record (creating it on the first attempt) and returns the record.
async function countMessageAttempt(appointmentId, kind, message, fields) {
  const match = { kind, message };
  const set = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`followUpMessages.$.${k}`, v]));
  for (let i = 0; i < 2; i += 1) {
    const updated = await Appointment.findOneAndUpdate(
      { _id: appointmentId, followUpMessages: { $elemMatch: match } },
      { $set: set, $inc: { 'followUpMessages.$.attempts': 1 } },
      { returnDocument: 'after', projection: 'followUpMessages' },
    ).lean();
    if (updated) return updated.followUpMessages.find((m) => m.kind === kind && m.message === message);
    // First result for this message: push a new record (only if a parallel call did not add it).
    const pushed = await Appointment.findOneAndUpdate(
      { _id: appointmentId, followUpMessages: { $not: { $elemMatch: match } } },
      { $push: { followUpMessages: { ...match, ...fields, attempts: 1 } } },
      { returnDocument: 'after', projection: 'followUpMessages' },
    ).lean();
    if (pushed) return pushed.followUpMessages.find((m) => m.kind === kind && m.message === message);
  }
  return null;
}

// POST /api/internal/followups/result { kind, appointmentId, message, status, error } — n8n reports
// what happened to one follow-up message. A failed message with attempts left unmarks the job, so
// the next run resends only the messages that failed; after 3 attempts it is given up.
export async function recordFollowUpResult(req, res) {
  const { kind, appointmentId, message, status, error } = req.body;
  if (!FOLLOW_UP_KINDS[kind].messages.includes(message)) {
    throw ApiError.badRequest(`The ${kind} follow-up has no ${message} message`, [{ field: 'message', message: 'Not part of this follow-up' }]);
  }
  if (!(await Appointment.exists({ _id: appointmentId }))) throw ApiError.notFound('Job not found');
  const fields = { status, at: new Date(), lastError: status === 'failed' ? String(error || 'Send failed').slice(0, 300) : undefined };
  const record = await countMessageAttempt(appointmentId, kind, message, fields);
  if (!record) throw ApiError.conflict('Could not record the result, please try again');

  if (status !== 'failed') return res.json({ success: true, kind, appointmentId, message, status, attempts: record.attempts });
  if (record.attempts >= MAX_FOLLOW_UP_ATTEMPTS) {
    await Appointment.updateOne(
      { _id: appointmentId, followUpMessages: { $elemMatch: { kind, message } } },
      { $set: { 'followUpMessages.$.status': 'gave_up' } },
    );
    return res.json({ success: true, kind, appointmentId, message, status: 'gave_up', attempts: record.attempts, retry: false });
  }
  // Unmark the job (a no-op when another failed message of the same job already did it).
  const { set, unset } = FOLLOW_UP_KINDS[kind];
  await Appointment.updateOne({ _id: appointmentId }, { $set: set, $unset: unset });
  res.json({ success: true, kind, appointmentId, message, status, attempts: record.attempts, retry: true, attemptsLeft: MAX_FOLLOW_UP_ATTEMPTS - record.attempts });
}

// Sends a customer email about one job (appointmentId), after checking the job's status.
async function sendJobEmail({ type, appointmentId }, statuses, send) {
  if (!appointmentId) throw ApiError.badRequest('appointmentId is required', [{ field: 'appointmentId', message: 'appointmentId is required' }]);
  const job = await Appointment.findById(appointmentId)
    .populate('customer', 'name email phone')
    .populate('technician', 'name phone')
    .populate({ path: 'order', select: 'orderId system package', populate: { path: 'package', select: 'name' } })
    .populate('ticket', 'ticketId category safetyRelated')
    .lean();
  if (!job || !job.customer || !job.technician) throw ApiError.notFound('Job not found');
  if (!statuses.includes(job.status)) {
    throw ApiError.conflict(`A ${type.replace('_', ' ')} cannot be sent for a job that is "${job.status.replace('_', ' ')}"`);
  }
  return send({ job, jobName: jobName(job) });
}

// Email types n8n may send. Each loads its own data and recipient from the ids it is given.
export const INTERNAL_EMAIL_TYPES = {
  // Customer, about one job
  appointment_reminder: (body) => sendJobEmail(body, ['scheduled', 'en_route'], notifyAppointmentReminder),
  rating_request: (body) => sendJobEmail(body, ['completed'], notifyRatingRequest),
  // Admin: overdue tickets and visits (still overdue when the email is sent)
  overdue_alert: async ({ ticketIds = [], appointmentIds = [] }) => {
    const [tickets, visits] = await Promise.all([overdueTicketsByIds(ticketIds), overdueJobsByIds(appointmentIds)]);
    if (!tickets.length && !visits.length) throw ApiError.badRequest('None of these tickets or visits is overdue');
    return notifyOverdueAlert({ tickets, visits });
  },
  // Customer: pending ticket follow-up (only while that follow-up is still what the ticket waits for)
  ticket_followup: async ({ ticketId, followUpKind }) => {
    const [followUp] = await ticketFollowUpsByIds(ticketId ? [ticketId] : []);
    if (!followUp || followUp.kind !== followUpKind || followUp.kind === 'admin_stale') {
      throw ApiError.conflict('This ticket is not waiting for that follow-up any more');
    }
    return notifyTicketFollowUp({ followUp });
  },
  // Admin: tickets with no update for 24 hours
  ticket_nudge: async ({ ticketIds = [] }) => {
    const tickets = (await ticketFollowUpsByIds(ticketIds)).filter((t) => t.kind === 'admin_stale');
    if (!tickets.length) throw ApiError.badRequest('None of these tickets is waiting for an update');
    return notifyStaleTicketsNudge({ tickets });
  },
  // Customer: warranty-expiry or preventive-maintenance reminder (reminderKeys from the due list)
  warranty_expiry: async ({ warrantyId, reminderKeys = [] }) => {
    const reminder = await warrantyReminderForEmail(warrantyId, reminderKeys);
    if (!reminder || reminder.kind !== 'warranty_expiry') throw ApiError.badRequest('No warranty parts match these reminder keys');
    return notifyWarrantyExpiry({ reminder });
  },
  maintenance_reminder: async ({ warrantyId, reminderKeys = [] }) => {
    const reminder = await warrantyReminderForEmail(warrantyId, reminderKeys);
    if (!reminder || reminder.kind !== 'maintenance') throw ApiError.badRequest('Not a maintenance reminder');
    return notifyMaintenanceReminder({ reminder });
  },
  // Admin: low-stock items (still low when the email is sent)
  low_stock_alert: async ({ itemIds = [], totalLow }) => {
    const items = await lowStockItemsByIds(itemIds);
    if (!items.length) throw ApiError.badRequest('None of these items is low on stock');
    return notifyLowStockAlert({ items, totalLow: Number(totalLow) || items.length });
  },
  // Admin: the daily summary for one Pakistan day
  daily_summary: async ({ date }) => {
    if (!date) throw ApiError.badRequest('date is required', [{ field: 'date', message: 'date is required' }]);
    return notifyDailySummary({ summary: await buildDailySummary(date) });
  },
};

// POST /api/internal/email/send { type, ...ids } — sends that email (see INTERNAL_EMAIL_TYPES).
export async function sendInternalEmail(req, res) {
  const { type, appointmentId } = req.body;
  const log = await INTERNAL_EMAIL_TYPES[type](req.body);
  res.json({ success: true, type, ...(appointmentId ? { appointmentId } : {}), status: log?.status || 'failed', error: log?.error });
}
