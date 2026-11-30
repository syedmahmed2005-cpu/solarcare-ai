// Dashboard module routes: /api/admin/dashboard (admin interface numbers) and
// /api/customer (customer interface overview).
import { Router } from 'express';
import { adminDashboard, adminNavigationCounts, customerOverview } from '../controllers/dashboard.controller.js';
import { allow } from '../middleware/auth.js';

const router = Router();

router.get('/admin/dashboard', allow('admin'), adminDashboard);
router.get('/admin/navigation-counts', allow('admin'), adminNavigationCounts);
router.get('/customer', allow('customer'), customerOverview);

export default router;
