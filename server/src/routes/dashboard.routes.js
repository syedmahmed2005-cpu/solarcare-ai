// Dashboard module routes: /api/admin/dashboard (admin interface numbers) and
// /api/customer (customer interface overview).
import { Router } from 'express';
import { z } from 'zod';
import { adminDashboard, adminNavigationCounts, customerOverview, getDailySummary, markDailySummarySent } from '../controllers/dashboard.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// n8n: the day whose summary it is about to send.
const summarySentSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date must be YYYY-MM-DD' }) });

const router = Router();

router.get('/admin/dashboard', allow('admin'), adminDashboard);
router.get('/admin/navigation-counts', allow('admin'), adminNavigationCounts);
router.get('/customer', allow('customer'), customerOverview);

// n8n (internal): admin daily summary (once per day)
router.get('/internal/reports/daily-summary', internalOnly, getDailySummary);
router.post('/internal/reports/daily-summary/sent', internalOnly, validate(summarySentSchema), markDailySummarySent);

export default router;
