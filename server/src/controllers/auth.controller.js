import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import { ApiError } from '../utils/ApiError.js';
import { signToken } from '../utils/token.js';

function authResponse(res, status, user) {
  res.status(status).json({ success: true, token: signToken(user), user });
}

// POST /api/auth/register  (customers only)
export async function register(req, res) {
  const { name, email, phone, password } = req.body;

  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists. Please log in instead.');
  }

  const user = new User({ name, email, phone, role: 'customer' });
  await user.setPassword(password);
  await user.save();

  authResponse(res, 201, user);
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Incorrect email or password');
  }
  if (!user.isActive) throw ApiError.forbidden('Your account has been disabled. Please contact support.');

  user.lastLoginAt = new Date();
  await user.save();
  authResponse(res, 200, user);
}

// GET /api/auth/me
export async function me(req, res) {
  const data = { success: true, user: req.user };
  if (req.user.role === 'technician') {
    data.technicianProfile = await TechnicianProfile.findOne({ user: req.user._id }).lean();
  }
  res.json(data);
}
