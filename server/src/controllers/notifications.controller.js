// Notifications module controller (internal, n8n): lets n8n send one of our branded Brevo
// emails by type (the backend loads the job and the recipient itself, so n8n never chooses an
// address or writes email content), and unmarks a follow-up whose send failed so it is retried.
import Appointment from '../models/Appointment.js';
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

// Follow-ups that can be retried: the "sent" fields each one sets on the Appointment.
export const FOLLOW_UP_KINDS = {
  reminder: { set: { reminderSent: false }, unset: { reminderSentAt: 1 }, sentField: 'reminderSentAt' },
  eta: { set: { etaSent: false }, unset: { etaSentAt: 1 }, sentField: 'etaSentAt' },
  rating: { set: {}, unset: { ratingRequestSentAt: 1 }, sentField: 'ratingRequestSentAt' },
};
const MAX_FOLLOW_UP_ATTEMPTS = 3;

// POST /api/internal/followups/failed { kind, appointmentId, error } — a WhatsApp or email of a
// follow-up failed: unmark it so the next run sends it again, until 3 attempts are used.
export async function markFollowUpFailed(req, res) {
  const { kind, appointmentId, error } = req.body;
  const { set, unset, sentField } = FOLLOW_UP_KINDS[kind];
  const job = await Appointment.findById(appointmentId, `${sentField} followUpAttempts`).lean();
  if (!job) throw ApiError.notFound('Job not found');
  const attempts = job.followUpAttempts?.[kind] || 0;
  const errorText = String(error || 'Send failed').slice(0, 300);

  // Both channels of one job may report a failure: only the first one unmarks it.
  if (!job[sentField]) return res.json({ success: true, kind, appointmentId, retry: true, attempts, alreadyUnmarked: true });
  if (attempts >= MAX_FOLLOW_UP_ATTEMPTS) {
    await Appointment.updateOne({ _id: appointmentId }, { $set: { [`followUpLastError.${kind}`]: errorText } });
    return res.json({ success: true, kind, appointmentId, retry: false, attempts, gaveUp: true });
  }
  await Appointment.updateOne(
    { _id: appointmentId },
    { $set: { ...set, [`followUpLastError.${kind}`]: errorText }, $unset: unset },
  );
  res.json({ success: true, kind, appointmentId, retry: true, attempts, attemptsLeft: MAX_FOLLOW_UP_ATTEMPTS - attempts });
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
