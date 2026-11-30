// Auth module controller (all interfaces): customer registration, login and "who am I".
// Technician accounts are created by the admin in the technicians module.
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import { ApiError } from '../utils/ApiError.js';
import { signToken } from '../middleware/auth.js';

// Sends the token and user back after a successful register/login.
function sendSession(res, status, user) {
  res.status(status).json({ success: true, token: signToken(user), user });
}

// POST /api/auth/register — creates a customer account.
export async function register(req, res) {
  const { name, email, phone, password } = req.body;
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists. Please log in instead.');
  }
  const user = new User({ name, email, phone, role: 'customer' });
  await user.setPassword(password);
  await user.save();
  sendSession(res, 201, user);
}

// POST /api/auth/login — checks email and password for any role.
export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await user.comparePassword(password))) throw ApiError.unauthorized('Incorrect email or password');
  if (!user.isActive) throw ApiError.forbidden('Your account has been disabled. Please contact support.');

  user.lastLoginAt = new Date();
  await user.save();
  sendSession(res, 200, user);
}

// GET /api/auth/me — returns the logged-in user (plus the technician profile for technicians).
export async function me(req, res) {
  const data = { success: true, user: req.user };
  if (req.user.role === 'technician') {
    data.technicianProfile = await TechnicianProfile.findOne({ user: req.user._id }).lean();
  }
  res.json(data);
}

// PATCH /api/auth/profile — updates the logged-in user's own contact details.
export async function updateProfile(req, res) {
  const { name, phone, address } = req.body;
  req.user.name = name;
  req.user.phone = phone;
  req.user.address = address;
  await req.user.save();
  res.json({ success: true, user: req.user });
}

// POST /api/auth/password — changes the logged-in user's password after checking the old one.
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user || !(await user.comparePassword(currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect', [{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  if (await user.comparePassword(newPassword)) {
    throw ApiError.badRequest('Choose a password different from your current password', [{ field: 'newPassword', message: 'New password must be different' }]);
  }

  await user.setPassword(newPassword);
  await user.save();
  res.json({ success: true, message: 'Password changed successfully' });
}
