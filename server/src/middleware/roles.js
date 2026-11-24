// Role-based access. Use after protect: router.get('/x', protect, requireRole('admin'), handler)
import { ApiError } from '../utils/ApiError.js';

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
}

export const customerOnly = requireRole('customer');
export const technicianOnly = requireRole('technician');
export const adminOnly = requireRole('admin');
