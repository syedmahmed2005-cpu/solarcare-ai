// Auth module controller (all interfaces): customer registration, login and "who am I".
// Technician accounts are created by the admin in the technicians module.
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { signToken } from '../middleware/auth.js';

const googleClient = config.googleClientId ? new OAuth2Client(config.googleClientId) : null;

// Sends the token and user back after a successful register/login.
function sendSession(res, status, user, extra = {}) {
  res.status(status).json({ success: true, token: signToken(user), user, ...extra });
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

// POST /api/auth/google — verifies a Google ID token and logs in or creates a customer account.
export async function googleLogin(req, res) {
  if (!googleClient) throw new ApiError(503, 'Google sign-in is not configured on the server yet.');

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw ApiError.unauthorized('Google sign-in could not be verified. Please try again.');
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw ApiError.unauthorized('Your Google account does not have a verified email address.');
  }

  const email = payload.email.trim().toLowerCase();
  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email }] }).select('+googleId');
  let isNew = false;

  if (user) {
    if (user.role !== 'customer') {
      throw ApiError.forbidden('Google sign-in is available only for customer accounts. Use the admin or technician login instead.');
    }
    if (!user.isActive) throw ApiError.forbidden('Your account has been disabled. Please contact support.');
    if (user.googleId && user.googleId !== payload.sub) {
      throw ApiError.conflict('This email is already connected to another Google account.');
    }
    if (!user.googleId) user.googleId = payload.sub;
    if (!user.avatarUrl && payload.picture) user.avatarUrl = payload.picture;
  } else {
    user = new User({
      name: payload.name?.trim() || email.split('@')[0],
      email,
      googleId: payload.sub,
      avatarUrl: payload.picture,
      role: 'customer',
    });
    isNew = true;
  }

  user.lastLoginAt = new Date();
  await user.save();
  sendSession(res, isNew ? 201 : 200, user, { isNew, profileIncomplete: !user.phone });
}

// GET /api/auth/me — returns the logged-in user (plus the technician profile for technicians).
export async function me(req, res) {
  const account = await User.findById(req.user._id).select('+passwordHash');
  const data = { success: true, user: req.user, hasPassword: Boolean(account?.passwordHash) };
  if (req.user.role === 'technician') {
    data.technicianProfile = await TechnicianProfile.findOne({ user: req.user._id }).lean();
  }
  res.json(data);
}

// PATCH /api/auth/profile — updates the logged-in user's own contact details.
export async function updateProfile(req, res) {
  const { name, phone, address, whatsappOptOut } = req.body;
  req.user.name = name;
  req.user.phone = phone;
  req.user.address = address;
  if (typeof whatsappOptOut === 'boolean') req.user.whatsappOptOut = whatsappOptOut;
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
