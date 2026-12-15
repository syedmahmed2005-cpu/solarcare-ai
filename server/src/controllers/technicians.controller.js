// Technicians module controller.
// Technician interface (/api/technician/...): dashboard, today's and upcoming jobs (installations
// and service visits), job detail (with the complaint, warranty and service history for visits),
// status updates (on the way, in progress), notes, photos (Cloudinary), completing an
// installation (order completed, stock consumed, warranty activated, receipt email) or a service
// visit (ticket resolved, service record added), and availability (working days, hours, leave).
// Admin interface (/api/admin/technicians): create, list, edit, deactivate, reset password.
import mongoose from 'mongoose';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Appointment from '../models/Appointment.js';
import Order from '../models/Order.js';
import InventoryItem from '../models/InventoryItem.js';
import Warranty from '../models/Warranty.js';
import Setting from '../models/Setting.js';
import Ticket from '../models/Ticket.js';
import { ApiError } from '../utils/ApiError.js';
import { pkDateString, pkDateFromString, runInBackground, requestNow, ALERT_REPEAT_HOURS } from '../utils/helpers.js';
import { uploadBuffer } from '../config/cloudinary.js';
import { config } from '../config/env.js';
import { notifyInstallationCompleted, notifyServiceVisitCompleted } from '../services/notify.js';
import { emitInstallationCompleted, staffNumbers, withLanguages } from '../services/events.js';
import { warrantyCheck, CATEGORY_LABELS } from '../services/tickets.js';
import { resolveTicket } from './tickets.controller.js';
import { followUpMessagesToSend } from './notifications.controller.js';

const ACTIVE_JOB_STATUSES = ['scheduled', 'en_route', 'in_progress'];
const MAX_PHOTOS_PER_JOB = 20;
// Which status a job may move to from its current status (completing has its own endpoint).
const NEXT_STATUSES = { scheduled: ['en_route', 'in_progress'], en_route: ['in_progress'] };
const ORDER_FIELDS = 'orderId status system package address customerNotes totalAmount installation.reservedItems installation.photos';
const TICKET_FIELDS = 'ticketId category description aiSummary safetyRelated safetyReason priority status warranty photos attemptedSteps';

// Counts a technician's future jobs that are still open.
function countUpcomingJobs(userId) {
  return Appointment.countDocuments({ technician: userId, status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $gte: new Date() } });
}

// Combines the user account with the technician profile and upcoming job count.
async function technicianView(user) {
  const [profile, upcomingJobs] = await Promise.all([TechnicianProfile.findOne({ user: user._id }).lean(), countUpcomingJobs(user._id)]);
  return { ...user.toJSON(), profile, upcomingJobs };
}

// Finds a technician account by id or stops with 404.
async function findTechnician(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Technician not found');
  const user = await User.findOne({ _id: id, role: 'technician' });
  if (!user) throw ApiError.notFound('Technician not found');
  return user;
}

// =====================================================================
// Technician interface
// =====================================================================

// Start and end of a Pakistan calendar day ("YYYY-MM-DD").
function pkDayRange(ymd) {
  const start = new Date(`${ymd}T00:00:00+05:00`);
  return { start, end: new Date(start.getTime() + 86400000) };
}

// Job list query with the order and customer each card needs.
function jobsQuery(filter) {
  return Appointment.find(filter)
    .populate({ path: 'order', select: ORDER_FIELDS, populate: { path: 'package', select: 'name capacityKw' } })
    .populate('ticket', TICKET_FIELDS)
    .populate('customer', 'name phone')
    .lean();
}

// Loads one of the logged-in technician's jobs (as a document, for changes) or stops with 404.
async function findMyJob(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Job not found');
  const job = await Appointment.findOne({ _id: req.params.id, technician: req.user._id });
  if (!job) throw ApiError.notFound('Job not found');
  return job;
}

// GET /api/technician/dashboard — counts, today's jobs and the next upcoming jobs.
export async function getDashboard(req, res) {
  const me = req.user._id;
  const today = pkDayRange(pkDateString());
  const monthStart = new Date(`${pkDateString().slice(0, 7)}-01T00:00:00+05:00`);

  const [todayJobs, upcomingJobs, upcomingCount, completedThisMonth, profile] = await Promise.all([
    jobsQuery({ technician: me, status: { $ne: 'cancelled' }, scheduledAt: { $gte: today.start, $lt: today.end } }).sort({ scheduledAt: 1 }),
    jobsQuery({ technician: me, status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $gte: today.end } }).sort({ scheduledAt: 1 }).limit(5),
    Appointment.countDocuments({ technician: me, status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $gte: today.end } }),
    Appointment.countDocuments({ technician: me, status: 'completed', completedAt: { $gte: monthStart } }),
    TechnicianProfile.findOne({ user: me }).lean(),
  ]);
  // Open jobs whose day has passed (should be finished or reported to the admin).
  const overdue = await Appointment.countDocuments({ technician: me, status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $lt: today.start } });

  res.json({
    success: true,
    stats: {
      today: todayJobs.length,
      upcoming: upcomingCount,
      completedThisMonth,
      overdue,
      ratingAvg: profile?.ratingAvg || 0,
      ratingCount: profile?.ratingCount || 0,
    },
    todayJobs,
    upcomingJobs,
  });
}

// GET /api/technician/jobs?view=active|completed — open jobs (oldest first) or finished jobs.
export async function listMyJobs(req, res) {
  const view = req.query.view === 'completed' ? 'completed' : 'active';
  const jobs =
    view === 'completed'
      ? await jobsQuery({ technician: req.user._id, status: 'completed' }).sort({ completedAt: -1 }).limit(100)
      : await jobsQuery({ technician: req.user._id, status: { $in: ACTIVE_JOB_STATUSES } }).sort({ scheduledAt: 1 });
  res.json({ success: true, view, jobs });
}

// GET /api/technician/jobs/:id — full job: customer, address, map link, system, parts list, notes, photos.
export async function getMyJob(req, res) {
  const job = await findMyJob(req);
  await job.populate([
    { path: 'order', select: `${ORDER_FIELDS} warranty installation.completedAt installation.receiptNo`, populate: { path: 'package', select: 'name capacityKw panels inverter battery components' } },
    { path: 'customer', select: 'name phone email' },
    { path: 'workNotes.by', select: 'name' },
    { path: 'ticket', select: TICKET_FIELDS },
  ]);
  // Parts list: what was reserved when scheduling, otherwise the order's parts list.
  let parts = job.order?.installation?.reservedItems?.map((r) => ({ sku: r.sku, name: r.name, quantity: r.quantity })) || [];
  if (!parts.length && job.order) {
    const components = job.order.system?.custom ? job.order.system.components : job.order.package?.components || [];
    const stock = await InventoryItem.checkStock(components);
    parts = stock.lines.map((l) => ({ sku: l.sku, name: l.name, quantity: l.needed }));
  }
  // Service visits: current warranty for the complaint and the customer's earlier visits.
  let warranty = null;
  let serviceHistory = [];
  if (job.type === 'service' && job.order) {
    warranty = job.ticket ? await warrantyCheck(job.order, job.ticket.category) : null;
    serviceHistory = await Appointment.find({ customer: job.customer._id, status: 'completed', _id: { $ne: job._id } })
      .sort({ completedAt: -1 })
      .limit(10)
      .populate('ticket', 'ticketId category')
      .populate('technician', 'name')
      .select('type completedAt workNotes ticket technician')
      .lean();
    serviceHistory = serviceHistory.map((a) => ({
      type: a.type,
      date: a.completedAt,
      technician: a.technician?.name,
      ticketId: a.ticket?.ticketId,
      problem: a.ticket ? CATEGORY_LABELS[a.ticket.category] : 'Installation',
      notes: (a.workNotes || []).map((n) => n.text).join(' · '),
    }));
  }
  res.json({
    success: true,
    job,
    parts: job.type === 'installation' ? parts : [],
    warranty,
    serviceHistory,
    categoryLabel: job.ticket ? CATEGORY_LABELS[job.ticket.category] : undefined,
    nextStatuses: NEXT_STATUSES[job.status] || [],
    canComplete: job.status === 'in_progress',
  });
}

// PATCH /api/technician/jobs/:id/status — "On the way" (en_route) or "In progress".
export async function updateJobStatus(req, res) {
  const job = await findMyJob(req);
  const { status } = req.body;
  if (!(NEXT_STATUSES[job.status] || []).includes(status)) {
    throw ApiError.conflict(`A job that is "${job.status.replace('_', ' ')}" cannot be set to "${status.replace('_', ' ')}"`);
  }
  job.status = status;
  job.statusHistory.push({ status, by: req.user._id });
  if (status === 'in_progress') job.startedAt = new Date();
  await job.save();

  // A service visit's ticket shows the technician's progress in its history.
  if (job.type === 'service' && job.ticket) {
    const note = status === 'en_route' ? `${req.user.name} is on the way` : `${req.user.name} started the visit`;
    await Ticket.updateOne({ _id: job.ticket }, { $push: { history: { status: 'visit_scheduled', note, by: req.user._id, at: new Date() } } });
  }

  // The order timeline shows "In Progress" once work starts on an installation.
  if (status === 'in_progress' && job.type === 'installation' && job.order) {
    const order = await Order.findById(job.order);
    if (order && order.status === 'scheduled') {
      order.status = 'in_progress';
      order.statusHistory.push({ status: 'in_progress', note: `Installation started by ${req.user.name}`, by: req.user._id });
      await order.save();
    }
  }
  res.json({ success: true, job });
}

// POST /api/technician/jobs/:id/notes — adds a work note.
export async function addJobNote(req, res) {
  const job = await findMyJob(req);
  if (job.status === 'completed' || job.status === 'cancelled') throw ApiError.conflict('Notes cannot be added to a finished job');
  job.workNotes.push({ text: req.body.text, by: req.user._id });
  await job.save();
  await job.populate('workNotes.by', 'name');
  res.status(201).json({ success: true, workNotes: job.workNotes });
}

// POST /api/technician/jobs/:id/photos — uploads up to 5 photos to Cloudinary.
export async function uploadJobPhotos(req, res) {
  const job = await findMyJob(req);
  if (job.status === 'cancelled') throw ApiError.conflict('Photos cannot be added to a cancelled job');
  if (!req.files?.length) {
    throw ApiError.badRequest('Choose at least one photo', [{ field: 'photos', message: 'Choose at least one photo' }]);
  }
  if (job.photos.length + req.files.length > MAX_PHOTOS_PER_JOB) {
    throw ApiError.badRequest(`A job can have at most ${MAX_PHOTOS_PER_JOB} photos`, [{ field: 'photos', message: `At most ${MAX_PHOTOS_PER_JOB} photos per job` }]);
  }

  const order = job.order ? await Order.findById(job.order, 'orderId installation') : null;
  const label = order?.orderId || String(job._id);
  const urls = [];
  for (const [i, file] of req.files.entries()) {
    const upload = await uploadBuffer(file.buffer, { folder: `solarcare/${job.type}-photos`, public_id: `${label}-${Date.now()}-${i}` });
    urls.push(upload.secure_url);
  }
  job.photos.push(...urls);
  await job.save();
  if (order && job.type === 'installation') {
    order.installation.photos.push(...urls);
    await order.save();
  }
  res.status(201).json({ success: true, photos: job.photos });
}

// POST /api/technician/jobs/:id/complete — finishes an installation or a service visit.
export async function completeJob(req, res) {
  const job = await findMyJob(req);
  if (job.status !== 'in_progress') throw ApiError.conflict('Start the job ("In progress") before marking it complete');
  if (job.type === 'service') return completeServiceVisit(job, req, res);
  return completeInstallation(job, req, res);
}

// Service visit done: the ticket is resolved (customer emailed with the visit photos), the admin
// gets a completion email with the same photos, and a service record is added
// to the order. The technician must describe the work done.
async function completeServiceVisit(job, req, res) {
  const workDone = (req.body.note || '').trim();
  if (workDone.length < 5) {
    throw ApiError.badRequest('Describe what you found and did (at least 5 characters)', [{ field: 'note', message: 'Describe the work done' }]);
  }
  const ticket = job.ticket ? await Ticket.findById(job.ticket) : null;
  const now = new Date();

  job.workNotes.push({ text: workDone, by: req.user._id, at: now });
  job.status = 'completed';
  job.completedAt = now;
  job.statusHistory.push({ status: 'completed', by: req.user._id, at: now });
  await job.save();
  await TechnicianProfile.updateOne({ user: req.user._id, activeJobs: { $gt: 0 } }, { $inc: { activeJobs: -1 } });

  if (job.order) {
    await Order.updateOne(
      { _id: job.order },
      {
        $push: {
          serviceHistory: {
            date: now,
            ticket: ticket?._id,
            ticketId: ticket?.ticketId,
            appointment: job._id,
            technician: req.user._id,
            technicianName: req.user.name,
            problem: ticket ? CATEGORY_LABELS[ticket.category] : 'Service visit',
            workDone,
            photos: job.photos,
          },
        },
      },
    );
  }
  if (ticket && !['resolved', 'closed'].includes(ticket.status)) {
    await resolveTicket(ticket, { note: workDone, by: req.user._id, from: 'technician', photos: job.photos });
  }
  // Admin copy with the visit photos (the customer's copy is the "ticket resolved" email above).
  const customer = await User.findById(job.customer, 'name phone');
  runInBackground(
    notifyServiceVisitCompleted({
      ticket,
      customer,
      technician: req.user,
      workDone,
      photos: job.photos,
      categoryLabel: ticket ? CATEGORY_LABELS[ticket.category] : undefined,
      completedAt: now,
    }),
    'service_visit_completed admin email',
  );
  res.json({ success: true, job, ticket: ticket && { ticketId: ticket.ticketId, status: ticket.status } });
}

// Installation done: order Completed, reserved stock consumed, warranty activated, installation
// receipt (with the installation photos) emailed to the customer and a completion email to the admin;
// needs at least one installation photo.
async function completeInstallation(job, req, res) {
  if (!job.photos.length) {
    throw ApiError.badRequest('Upload at least one installation photo before completing the job', [{ field: 'photos', message: 'Upload at least one photo' }]);
  }

  const order = await Order.findById(job.order).populate('customer', 'name email phone').populate('package', 'name capacityKw panels inverter battery');
  if (!order) throw ApiError.notFound('The order for this job was not found');
  if (order.status === 'completed') throw ApiError.conflict('This order is already completed');

  const now = new Date();
  if (req.body.note) job.workNotes.push({ text: req.body.note, by: req.user._id, at: now });

  // 1. Stock: the reserved parts are now installed.
  const consumed = await InventoryItem.consumeForOrder(order.installation?.reservedItems, order, req.user._id);

  // 2. Warranty, from the installation date (periods from settings).
  const { warrantyYears } = await Setting.getMany(['warrantyYears']);
  const warranty = await Warranty.activateForOrder(order, now, warrantyYears);

  // 3. Order: Completed, with the installation receipt number and the technician's notes.
  order.set({
    status: 'completed',
    warranty: warranty._id,
    'installation.completedAt': now,
    'installation.receiptNo': `IR-${order.orderId.slice(3)}`,
    'installation.notes': job.workNotes.map((n) => n.text).join('\n'),
  });
  order.statusHistory.push({ status: 'completed', note: `Installation completed by ${req.user.name}`, by: req.user._id, at: now });
  await order.save();

  // 4. The job itself, and the technician's workload.
  job.status = 'completed';
  job.completedAt = now;
  job.statusHistory.push({ status: 'completed', by: req.user._id, at: now });
  await job.save();
  await TechnicianProfile.updateOne({ user: req.user._id, activeJobs: { $gt: 0 } }, { $inc: { activeJobs: -1 } });

  runInBackground(
    notifyInstallationCompleted({ order, customer: order.customer, technician: req.user, warranty, photos: job.photos, workNotes: order.installation.notes }),
    'installation_completed emails',
  );
  emitInstallationCompleted({ order, customer: order.customer, technician: req.user, warranty });
  res.json({ success: true, job, order: { orderId: order.orderId, status: order.status, receiptNo: order.installation.receiptNo }, warranty, consumed });
}

// GET /api/technician/availability — working days, hours, leave days (as "YYYY-MM-DD").
export async function getMyAvailability(req, res) {
  const profile = await TechnicianProfile.findOne({ user: req.user._id }).lean();
  if (!profile) throw ApiError.notFound('Your technician profile is missing. Please contact the admin.');
  const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(d));
  res.json({
    success: true,
    availability: profile.availability,
    leaveDays: (profile.leaveDays || []).map(ymd).filter((d) => d >= pkDateString()).sort(),
    skills: profile.skills,
    serviceAreas: profile.serviceAreas,
  });
}

// PUT /api/technician/availability — saves working days, hours and leave days; a leave day
// that already has a job is refused (the admin must reschedule it first).
export async function updateMyAvailability(req, res) {
  const { workDays, startHour, endHour, leaveDays } = req.body;
  const profile = await TechnicianProfile.findOne({ user: req.user._id });
  if (!profile) throw ApiError.notFound('Your technician profile is missing. Please contact the admin.');

  const days = [...new Set(leaveDays)].sort();
  const busyDays = [];
  for (const ymd of days) {
    const { start, end } = pkDayRange(ymd);
    if (await Appointment.exists({ technician: req.user._id, status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $gte: start, $lt: end } })) busyDays.push(ymd);
  }
  if (busyDays.length) {
    const message = `You have a job on ${busyDays.join(', ')}. Ask the admin to reschedule it before taking leave.`;
    throw ApiError.conflict(message, [{ field: 'leaveDays', message }]);
  }

  profile.set({
    'availability.workDays': [...new Set(workDays)].sort(),
    'availability.startHour': startHour,
    'availability.endHour': endHour,
    leaveDays: days.map(pkDateFromString),
  });
  await profile.save();
  res.json({ success: true, availability: profile.availability, leaveDays: days });
}

// =====================================================================
// Internal (n8n): technician morning schedule
// =====================================================================

// Open jobs with what the n8n follow-up messages need (technician, customer, order / ticket).
function followUpJobsQuery(filter) {
  return Appointment.find(filter)
    .sort({ scheduledAt: 1 })
    .populate('technician', 'name phone role isActive')
    .populate('customer', 'name email phone')
    .populate({ path: 'order', select: 'orderId system package', populate: { path: 'package', select: 'name' } })
    .populate('ticket', 'ticketId category safetyRelated')
    .lean();
}

// One job as n8n sees it: time, type, reference, what it is about, customer, technician and links.
function followUpJobView(job) {
  const base = config.clientUrl;
  const isVisit = job.type === 'service';
  return {
    appointmentId: job._id,
    time: new Date(job.scheduledAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' }),
    dateText: new Date(job.scheduledAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }),
    scheduledAt: job.scheduledAt,
    durationHours: job.durationHours,
    type: isVisit ? 'Service visit' : 'Installation',
    status: job.status,
    reference: job.ticket?.ticketId || job.order?.orderId || '',
    details: isVisit
      ? `${CATEGORY_LABELS[job.ticket?.category] || 'Complaint'}${job.ticket?.safetyRelated ? ' (SAFETY)' : ''}`
      : job.order?.system?.name || job.order?.package?.name || 'Solar system',
    safetyRelated: Boolean(job.ticket?.safetyRelated),
    customer: { name: job.customer?.name || '', phone: job.customer?.phone || null },
    technician: { name: job.technician?.name || '', phone: job.technician?.phone || null },
    address: job.location?.address || '',
    mapUrl: job.location?.mapUrl || '',
    jobLink: `${base}/technician/jobs/${job._id}`,
    customerLink: job.ticket?.ticketId ? `${base}/customer/tickets/${job.ticket.ticketId}` : `${base}/customer/orders/${job.order?.orderId || ''}`,
  };
}

// Only active technician accounts get follow-up messages.
const hasActiveTechnician = (job) => job.technician && job.technician.role === 'technician' && job.technician.isActive && job.customer;

// GET /api/internal/technicians/today-jobs?date=YYYY-MM-DD — every active technician with open jobs
// on that Pakistan day (default today), jobs in time order, with what the WhatsApp list needs.
export async function listTodayJobsForSchedule(req, res) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : pkDateString();
  const { start, end } = pkDayRange(date);
  const jobs = await followUpJobsQuery({ status: { $in: ACTIVE_JOB_STATUSES }, scheduledAt: { $gte: start, $lt: end } });

  const byTechnician = new Map();
  for (const job of jobs) {
    const tech = job.technician;
    if (!tech || tech.role !== 'technician' || !tech.isActive) continue;
    if (!byTechnician.has(String(tech._id))) byTechnician.set(String(tech._id), { id: tech._id, name: tech.name, phone: tech.phone || null, jobs: [] });
    byTechnician.get(String(tech._id)).jobs.push(followUpJobView(job));
  }
  const technicians = await withLanguages([...byTechnician.values()]);
  res.json({
    success: true,
    date,
    dateText: new Date(`${date}T12:00:00+05:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }),
    technicianCount: technicians.length,
    jobCount: technicians.reduce((n, t) => n + t.jobs.length, 0),
    technicians,
  });
}

// =====================================================================
// Internal (n8n): appointment reminders and ETA + location request
// =====================================================================

// Reminder window: jobs starting between 2 and 25 hours from now (the hourly run reaches each
// job about 24 hours before; jobs booked at short notice still get one if 2+ hours are left).
const REMINDER_FROM_HOURS = 2;
const REMINDER_TO_HOURS = 25;

// GET /api/internal/appointments/reminders-due?now=ISO — scheduled jobs starting in about 24 hours
// whose reminder has not been sent yet.
export async function listRemindersDue(req, res) {
  const now = requestNow(req);
  const jobs = await followUpJobsQuery({
    status: 'scheduled',
    reminderSent: { $ne: true },
    scheduledAt: { $gt: new Date(now.getTime() + REMINDER_FROM_HOURS * 3600000), $lte: new Date(now.getTime() + REMINDER_TO_HOURS * 3600000) },
  });
  const due = jobs.filter(hasActiveTechnician).map(followUpJobView);
  res.json({ success: true, now, count: due.length, jobs: due });
}

// POST /api/internal/appointments/:id/reminder-sent — marks the reminder as sent (only once).
export async function markReminderSent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Job not found');
  const job = await Appointment.findOneAndUpdate(
    { _id: req.params.id, reminderSent: { $ne: true } },
    { $set: { reminderSent: true, reminderSentAt: new Date() } },
    { returnDocument: 'after' },
  );
  // `send`: the messages still to go out (all on the first run, only the failed ones on a retry).
  if (job) return res.json({ success: true, appointmentId: job._id, alreadySent: false, reminderSentAt: job.reminderSentAt, send: followUpMessagesToSend(job, 'reminder') });
  const existing = await Appointment.findById(req.params.id, 'reminderSentAt').lean();
  if (!existing) throw ApiError.notFound('Job not found');
  res.json({ success: true, appointmentId: existing._id, alreadySent: true, reminderSentAt: existing.reminderSentAt });
}

// ETA window: scheduled jobs starting within the next 60 minutes (or up to 30 minutes late).
const ETA_BEFORE_MINUTES = 60;
const ETA_LATE_MINUTES = 30;

// GET /api/internal/appointments/eta-due?now=ISO — jobs whose ETA message is due: the technician
// tapped "On the way", or a scheduled job starts within the next 60 minutes.
export async function listEtaDue(req, res) {
  const now = requestNow(req);
  const jobs = await followUpJobsQuery({
    etaSent: { $ne: true },
    $or: [
      { status: 'en_route', scheduledAt: { $gte: new Date(now.getTime() - 12 * 3600000) } },
      {
        status: 'scheduled',
        scheduledAt: { $gte: new Date(now.getTime() - ETA_LATE_MINUTES * 60000), $lte: new Date(now.getTime() + ETA_BEFORE_MINUTES * 60000) },
      },
    ],
  });
  const due = jobs.filter(hasActiveTechnician).map((job) => ({
    ...followUpJobView(job),
    reason: job.status === 'en_route' ? 'on_the_way' : 'starting_soon',
    minutesToStart: Math.round((new Date(job.scheduledAt) - now) / 60000),
  }));
  const customers = await withLanguages(due.map((job) => job.customer));
  res.json({ success: true, now, count: due.length, jobs: due.map((job, i) => ({ ...job, customer: customers[i] })) });
}

// POST /api/internal/appointments/:id/eta-sent — marks the ETA message as sent (only once) and
// remembers on the customer that we are waiting for their location pin for this job.
export async function markEtaSent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Job not found');
  const sentAt = new Date();
  const job = await Appointment.findOneAndUpdate(
    { _id: req.params.id, etaSent: { $ne: true } },
    { $set: { etaSent: true, etaSentAt: sentAt } },
    { returnDocument: 'after' },
  );
  if (!job) {
    const existing = await Appointment.findById(req.params.id, 'etaSentAt').lean();
    if (!existing) throw ApiError.notFound('Job not found');
    return res.json({ success: true, appointmentId: existing._id, alreadySent: true, etaSentAt: existing.etaSentAt });
  }
  await User.updateOne({ _id: job.customer }, { $set: { awaitingLocationFor: { appointment: job._id, requestedAt: sentAt } } });
  res.json({ success: true, appointmentId: job._id, alreadySent: false, etaSentAt: job.etaSentAt, awaitingLocation: true, send: followUpMessagesToSend(job, 'eta') });
}

// =====================================================================
// Internal (n8n): overdue visits (admin alerts)
// =====================================================================

// A job not started 1 hour after its start time, or still in progress after its expected end, is overdue.
const OVERDUE_START_GRACE_HOURS = 1;

// One overdue job for the alert: the follow-up view plus how late it is and the admin link.
function overdueJobView(job, now) {
  const base = config.clientUrl;
  const start = new Date(job.scheduledAt).getTime();
  const started = job.status === 'in_progress';
  const dueBy = started ? start + (job.durationHours || 3) * 3600000 : start + OVERDUE_START_GRACE_HOURS * 3600000;
  return {
    ...followUpJobView(job),
    overdueReason: started ? 'in progress past its expected end' : job.status === 'en_route' ? 'on the way, not started' : 'not started',
    hoursOverdue: Math.max(0, Math.floor((now.getTime() - dueBy) / 3600000)),
    adminLink: job.ticket?.ticketId ? `${base}/admin/tickets/${job.ticket.ticketId}` : `${base}/admin/orders/${job.order?.orderId || ''}`,
  };
}

// Overdue open jobs (installations and service visits), most overdue first.
export async function findOverdueJobs(now, extraFilter = {}) {
  const jobs = await followUpJobsQuery({
    status: { $in: ACTIVE_JOB_STATUSES },
    scheduledAt: { $lt: new Date(now.getTime() - OVERDUE_START_GRACE_HOURS * 3600000) },
    ...extraFilter,
  });
  return jobs
    .filter((job) => job.customer && job.technician)
    .filter((job) => job.status !== 'in_progress' || new Date(job.scheduledAt).getTime() + (job.durationHours || 3) * 3600000 < now.getTime())
    .map((job) => overdueJobView(job, now))
    .sort((a, b) => b.hoursOverdue - a.hoursOverdue);
}

// Not alerted within the last ALERT_REPEAT_HOURS (n8n overdue alerts).
const jobAlertableFilter = (now) => ({
  $or: [{ overdueAlertedAt: { $exists: false } }, { overdueAlertedAt: { $lt: new Date(now.getTime() - ALERT_REPEAT_HOURS * 3600000) } }],
});

// GET /api/internal/appointments/overdue?alertable=1&now=ISO — installations and visits past their
// time and not completed. alertable=1 leaves out jobs alerted in the last 12 hours.
export async function listOverdueJobs(req, res) {
  const now = requestNow(req);
  const visits = await findOverdueJobs(now, req.query.alertable === '1' ? jobAlertableFilter(now) : {});
  const { admin } = await staffNumbers();
  res.json({ success: true, now, alertRepeatHours: ALERT_REPEAT_HOURS, count: visits.length, admin, visits });
}

// POST /api/internal/appointments/overdue/alerted { ids } — n8n marks jobs as alerted (before
// sending); returns only the ids it marked, so a job is never alerted twice within 12 hours.
export async function markOverdueJobsAlerted(req, res) {
  const now = new Date();
  const eligible = await Appointment.find({ _id: { $in: req.body.ids }, ...jobAlertableFilter(now) }, '_id').lean();
  const ids = eligible.map((j) => j._id);
  if (ids.length) await Appointment.updateMany({ _id: { $in: ids } }, { $set: { overdueAlertedAt: now } });
  res.json({ success: true, ids, count: ids.length });
}

// Overdue jobs by id, for the admin alert email.
export async function overdueJobsByIds(ids = []) {
  if (!ids.length) return [];
  return findOverdueJobs(new Date(), { _id: { $in: ids } });
}

// =====================================================================
// Admin interface
// =====================================================================

// GET /api/admin/technicians — all technicians, active first.
export async function listTechnicians(req, res) {
  const users = await User.find({ role: 'technician' }).sort({ isActive: -1, name: 1 });
  res.json({ success: true, technicians: await Promise.all(users.map(technicianView)) });
}

// POST /api/admin/technicians — creates a technician login and profile.
export async function createTechnician(req, res) {
  const { name, email, phone, password, skills, serviceAreas, availability } = req.body;
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists', [{ field: 'email', message: 'This email is already used' }]);
  }
  const user = new User({ name, email, phone, role: 'technician' });
  await user.setPassword(password);
  await user.save();
  await TechnicianProfile.create({ user: user._id, skills, serviceAreas, availability });
  res.status(201).json({ success: true, technician: await technicianView(user) });
}

// PATCH /api/admin/technicians/:id — edits details, or deactivates/activates the account.
export async function updateTechnician(req, res) {
  const user = await findTechnician(req.params.id);
  const { name, email, phone, isActive, skills, serviceAreas, availability } = req.body;

  if (email && email !== user.email && (await User.exists({ email }))) {
    throw ApiError.conflict('An account with this email already exists', [{ field: 'email', message: 'This email is already used' }]);
  }
  if (isActive === false) {
    const upcoming = await countUpcomingJobs(user._id);
    if (upcoming) throw ApiError.conflict(`This technician has ${upcoming} upcoming job${upcoming > 1 ? 's' : ''}. Reassign them before deactivating.`);
  }

  const accountChanges = Object.fromEntries(Object.entries({ name, email, phone, isActive }).filter(([, v]) => v !== undefined));
  user.set(accountChanges);
  await user.save();

  const profileChanges = Object.fromEntries(Object.entries({ skills, serviceAreas, availability }).filter(([, v]) => v !== undefined));
  if (Object.keys(profileChanges).length) {
    await TechnicianProfile.updateOne({ user: user._id }, { $set: profileChanges, $setOnInsert: { user: user._id } }, { upsert: true });
  }
  res.json({ success: true, technician: await technicianView(user) });
}

// PATCH /api/admin/technicians/:id/password — sets a new password for a technician.
export async function resetTechnicianPassword(req, res) {
  const user = await findTechnician(req.params.id);
  await user.setPassword(req.body.password);
  await user.save();
  res.json({ success: true, message: `New password set for ${user.name}.` });
}
