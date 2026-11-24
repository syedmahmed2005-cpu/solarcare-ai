// Role-protected route groups for the three logged-in interfaces.
// Each group starts with a GET / summary; module routes are added here as they are built.
import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';

function areaRouter(role) {
  const router = Router();
  router.use(protect, requireRole(role));
  router.get('/', (req, res) => {
    res.json({ success: true, area: role, user: { id: req.user._id, name: req.user.name, role: req.user.role } });
  });
  return router;
}

export const customerRouter = areaRouter('customer');
export const technicianRouter = areaRouter('technician');
export const adminRouter = areaRouter('admin');
