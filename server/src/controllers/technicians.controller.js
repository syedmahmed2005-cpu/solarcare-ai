// Technicians module controller. Admin interface: create technician accounts with skills,
// service areas and working hours; edit; deactivate. Technician interface: home summary
// (the technician pages are built later in Day 2).
import mongoose from 'mongoose';
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Appointment from '../models/Appointment.js';
import { ApiError } from '../utils/ApiError.js';

const ACTIVE_JOB_STATUSES = ['scheduled', 'en_route', 'in_progress'];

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

// GET /api/technician — technician interface home (summary for now).
export async function technicianHome(req, res) {
  res.json({ success: true, area: 'technician', user: { id: req.user._id, name: req.user.name, role: req.user.role } });
}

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
