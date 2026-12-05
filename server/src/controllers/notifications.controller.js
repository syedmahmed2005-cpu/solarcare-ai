// Notifications module controller (internal, n8n): lets n8n send one of our branded Brevo
// emails by type (the backend loads the job and the recipient itself, so n8n never chooses an
// address or writes email content), and unmarks a follow-up whose send failed so it is retried.
import Appointment from '../models/Appointment.js';
import { ApiError } from '../utils/ApiError.js';
import { notifyAppointmentReminder, notifyRatingRequest } from '../services/notify.js';
import { CATEGORY_LABELS } from '../services/tickets.js';

// Email types n8n may send: the job status each needs and the notify function that sends it.
export const INTERNAL_EMAIL_TYPES = {
  appointment_reminder: { statuses: ['scheduled', 'en_route'], send: notifyAppointmentReminder },
  rating_request: { statuses: ['completed'], send: notifyRatingRequest },
};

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

// POST /api/internal/email/send { type, appointmentId } — sends that email to the job's customer.
export async function sendInternalEmail(req, res) {
  const { type, appointmentId } = req.body;
  const job = await Appointment.findById(appointmentId)
    .populate('customer', 'name email phone')
    .populate('technician', 'name phone')
    .populate({ path: 'order', select: 'orderId system package', populate: { path: 'package', select: 'name' } })
    .populate('ticket', 'ticketId category safetyRelated')
    .lean();
  if (!job || !job.customer || !job.technician) throw ApiError.notFound('Job not found');

  const emailType = INTERNAL_EMAIL_TYPES[type];
  if (!emailType.statuses.includes(job.status)) {
    throw ApiError.conflict(`A ${type.replace('_', ' ')} cannot be sent for a job that is "${job.status.replace('_', ' ')}"`);
  }

  const log = await emailType.send({ job, jobName: jobName(job) });
  res.json({ success: true, type, appointmentId: job._id, status: log?.status || 'failed', error: log?.error });
}
