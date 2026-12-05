// Notifications module controller (internal, n8n): lets n8n send one of our branded Brevo
// emails by type. The backend loads the job and the recipient itself, so n8n never chooses
// an address or writes email content. Sending goes through services/notify.js as always.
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
