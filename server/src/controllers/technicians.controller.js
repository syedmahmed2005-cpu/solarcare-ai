// Technicians module controller.
// Technician interface (/api/technician/...): dashboard, today's and upcoming jobs, job detail,
// status updates (on the way, in progress), notes, photos (Cloudinary), completing an
// installation (order completed, stock consumed, warranty activated, receipt email) and
// availability (working days, hours, leave days).
// Admin interface (/api/admin/technicians): create, list, edit and deactivate technicians.
import mongoose from 'mongoose';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Appointment from '../models/Appointment.js';
import Order from '../models/Order.js';
import InventoryItem from '../models/InventoryItem.js';
import Warranty from '../models/Warranty.js';
import Setting from '../models/Setting.js';
import { ApiError } from '../utils/ApiError.js';
import { pkDateString, pkDateFromString, runInBackground } from '../utils/helpers.js';
import { uploadBuffer } from '../config/cloudinary.js';
import { notifyInstallationCompleted } from '../services/notify.js';

const ACTIVE_JOB_STATUSES = ['scheduled', 'en_route', 'in_progress'];
const MAX_PHOTOS_PER_JOB = 20;
// Which status a job may move to from its current status (completing has its own endpoint).
const NEXT_STATUSES = { scheduled: ['en_route', 'in_progress'], en_route: ['in_progress'] };
const ORDER_FIELDS = 'orderId status system package address customerNotes totalAmount installation.reservedItems installation.photos';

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
  ]);
  // Parts list: what was reserved when scheduling, otherwise the order's parts list.
  let parts = job.order?.installation?.reservedItems?.map((r) => ({ sku: r.sku, name: r.name, quantity: r.quantity })) || [];
  if (!parts.length && job.order) {
    const components = job.order.system?.custom ? job.order.system.components : job.order.package?.components || [];
    const stock = await InventoryItem.checkStock(components);
    parts = stock.lines.map((l) => ({ sku: l.sku, name: l.name, quantity: l.needed }));
  }
  res.json({ success: true, job, parts, nextStatuses: NEXT_STATUSES[job.status] || [], canComplete: job.status === 'in_progress' });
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

// POST /api/technician/jobs/:id/complete — finishes an installation: order Completed, reserved
// stock consumed, warranty activated, receipt + rating request emailed to the customer.
export async function completeJob(req, res) {
  const job = await findMyJob(req);
  if (job.type !== 'installation') throw ApiError.badRequest('Only installation jobs can be completed here for now');
  if (job.status !== 'in_progress') throw ApiError.conflict('Start the job ("In progress") before marking it complete');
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

  runInBackground(notifyInstallationCompleted({ order, customer: order.customer, technician: req.user, warranty }), 'installation_completed email');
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
