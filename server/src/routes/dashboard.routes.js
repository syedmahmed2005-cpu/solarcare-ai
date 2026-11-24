// Dashboard module routes: /api/admin/dashboard (admin interface numbers) and
// /api/customer (customer interface overview).
import { Router } from 'express';
import { adminDashboard, customerOverview } from '../controllers/dashboard.controller.js';
import { allow } from '../middleware/auth.js';

const router = Router();

router.get('/admin/dashboard', allow('admin'), adminDashboard);
router.get('/customer', allow('customer'), customerOverview);

export default router;
