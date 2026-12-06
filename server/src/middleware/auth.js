// Authentication and role checks for protected API routes (all interfaces).
// Clients send "Authorization: Bearer <token>". Use allow('admin') in a route to require
// a logged-in user with one of the given roles.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/env.js';

// Creates the login token (JWT) for a user.
export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

// Requires a valid token and puts the logged-in user on req.user.
export async function protect(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(ApiError.unauthorized());

  const payload = jwt.verify(token, config.jwtSecret); // invalid/expired -> 401 in the error handler
  const user = await User.findById(payload.sub);
  if (!user) return next(ApiError.unauthorized('Your account no longer exists. Please register again.'));
  if (!user.isActive) return next(ApiError.forbidden('Your account has been disabled. Please contact support.'));

  req.user = user;
  next();
}

// Lets only users with one of the given roles continue (use after protect).
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
}

// For n8n only: requires the X-Internal-Key header to match INTERNAL_API_KEY (/api/internal/*).
export function internalOnly(req, res, next) {
  const key = String(req.headers['x-internal-key'] || '');
  const expected = String(config.internalApiKey || '');
  // Constant-time comparison, so the key cannot be guessed from response timing.
  const ok = expected && key.length === expected.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(expected));
  if (!ok) return next(ApiError.unauthorized('Invalid internal key'));
  next();
}

// Shortcut for routes: logged in AND one of these roles, e.g. router.get('/x', allow('admin'), handler).
export function allow(...roles) {
  return [protect, requireRole(...roles)];
}
