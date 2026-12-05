// Warranties module routes. Customer: /api/customer/warranties (list, and one warranty for the
// printable warranty page).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { listMyWarranties, getMyWarranty, listWarranties, listWarrantyRemindersDue, markWarrantyRemindersSent } from '../controllers/warranties.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// n8n: the warranty reminders it is about to send (each key at most once).
const remindersSentSchema = z.object({
  items: z
    .array(
      z.object({
        warrantyId: z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Invalid warrantyId' }),
        keys: z.array(z.string().regex(/^(expiry:[a-f0-9]{24}:(30|7)|maintenance:\d+)$/, { error: 'Invalid reminder key' })).min(1).max(10),
      }),
    )
    .max(500)
    .default([]),
});

const router = Router();

router.get('/customer/warranties', allow('customer'), listMyWarranties);
router.get('/customer/warranties/:id', allow('customer'), getMyWarranty);

router.get('/admin/warranties', allow('admin'), listWarranties);

// n8n (internal): warranty-expiry and preventive-maintenance reminders
router.get('/internal/warranties/reminders-due', internalOnly, listWarrantyRemindersDue);
router.post('/internal/warranties/reminders/sent', internalOnly, validate(remindersSentSchema), markWarrantyRemindersSent);

export default router;
