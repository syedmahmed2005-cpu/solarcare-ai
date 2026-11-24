// Role-protected route group for the technician interface.
// The customer and admin areas have their own files (customer.routes.js, admin.routes.js).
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

export const technicianRouter = areaRouter('technician');
