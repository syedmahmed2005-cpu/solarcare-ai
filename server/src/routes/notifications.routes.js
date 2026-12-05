// Notifications module routes (internal, n8n, X-Internal-Key): POST /api/internal/email/send sends
// one of our branded Brevo emails by type; POST /api/internal/followups/failed unmarks a follow-up
// whose send failed so the next run retries it (max 3 attempts).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { sendInternalEmail, markFollowUpFailed, INTERNAL_EMAIL_TYPES, FOLLOW_UP_KINDS } from '../controllers/notifications.controller.js';
import { internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// n8n: which email to send and for which job.
const objectId = (label) => z.string().refine((v) => mongoose.isValidObjectId(v), { error: `${label} is not valid` });
const sendEmailSchema = z.object({
  type: z.enum(Object.keys(INTERNAL_EMAIL_TYPES), { error: `type must be one of: ${Object.keys(INTERNAL_EMAIL_TYPES).join(', ')}` }),
  appointmentId: objectId('appointmentId').optional(), // customer emails about one job
  ticketIds: z.array(objectId('ticketIds')).max(200).optional(), // admin alerts
  appointmentIds: z.array(objectId('appointmentIds')).max(200).optional(),
  ticketId: objectId('ticketId').optional(), // customer ticket follow-up
  followUpKind: z.enum(['confirm_visit', 'confirm_resolved']).optional(),
  warrantyId: objectId('warrantyId').optional(), // customer warranty / maintenance reminders
  reminderKeys: z.array(z.string().max(60)).max(10).optional(),
  itemIds: z.array(objectId('itemIds')).max(500).optional(), // admin low-stock alert
  totalLow: z.coerce.number().int().min(0).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date must be YYYY-MM-DD' }).optional(), // admin daily summary
});

// n8n: which follow-up of which job failed to send.
const followUpFailedSchema = z.object({
  kind: z.enum(Object.keys(FOLLOW_UP_KINDS), { error: `kind must be one of: ${Object.keys(FOLLOW_UP_KINDS).join(', ')}` }),
  appointmentId: z.string({ error: 'appointmentId is required' }).refine((v) => mongoose.isValidObjectId(v), { error: 'appointmentId is not valid' }),
  error: z.string().max(1000).optional(),
});

const router = Router();

router.post('/internal/email/send', internalOnly, validate(sendEmailSchema), sendInternalEmail);
router.post('/internal/followups/failed', internalOnly, validate(followUpFailedSchema), markFollowUpFailed);

export default router;
