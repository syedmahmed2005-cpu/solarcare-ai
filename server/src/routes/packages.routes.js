// Packages module routes: /api/packages (public list and detail) and
// /api/admin/packages/:id (admin price / visibility change).
import { Router } from 'express';
import { z } from 'zod';
import { listPackages, getPackage, updatePackage } from '../controllers/packages.controller.js';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const packageUpdateSchema = z
  .object({
    price: z.coerce.number({ error: 'Enter a price' }).int({ error: 'Whole rupees only' }).min(10000, { error: 'At least Rs 10,000' }).max(100000000),
    active: z.boolean(),
  })
  .partial();

const router = Router();

router.get('/packages', listPackages);
router.get('/packages/:id', getPackage);
router.patch('/admin/packages/:id', allow('admin'), validate(packageUpdateSchema), updatePackage);

export default router;
