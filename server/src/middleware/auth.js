// JWT authentication. Expects "Authorization: Bearer <token>" and attaches req.user.
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyToken } from '../utils/token.js';

export async function protect(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(ApiError.unauthorized());

  const payload = verifyToken(token); // throws on invalid/expired tokens -> 401 in errorHandler
  const user = await User.findById(payload.sub);
  if (!user) return next(ApiError.unauthorized('Your account no longer exists. Please register again.'));
  if (!user.isActive) return next(ApiError.forbidden('Your account has been disabled. Please contact support.'));

  req.user = user;
  next();
}
