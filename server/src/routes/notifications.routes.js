// Notifications module routes (internal, n8n, X-Internal-Key): POST /api/internal/email/send sends
// one of our branded Brevo emails by type; POST /api/internal/followups/result records each
// follow-up message's result (a failed one is resent on the next run, max 3 attempts per message).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  sendInternalEmail, recordFollowUpResult, INTERNAL_EMAIL_TYPES, FOLLOW_UP_KINDS, FOLLOW_UP_MESSAGES,
  listInAppNotifications, markInAppNotificationRead, markAllInAppNotificationsRead,
} from '../controllers/notifications.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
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

// n8n: the result of one follow-up message of one job.
const followUpResultSchema = z.object({
  kind: z.enum(Object.keys(FOLLOW_UP_KINDS), { error: `kind must be one of: ${Object.keys(FOLLOW_UP_KINDS).join(', ')}` }),
  appointmentId: z.string({ error: 'appointmentId is required' }).refine((v) => mongoose.isValidObjectId(v), { error: 'appointmentId is not valid' }),
  message: z.enum(FOLLOW_UP_MESSAGES, { error: `message must be one of: ${FOLLOW_UP_MESSAGES.join(', ')}` }),
  status: z.enum(['sent', 'skipped', 'failed'], { error: 'status must be sent, skipped or failed' }),
  error: z.string().max(1000).optional(),
});

const router = Router();

router.get('/notifications', allow('customer', 'admin', 'technician'), listInAppNotifications);
router.patch('/notifications/read-all', allow('customer', 'admin', 'technician'), markAllInAppNotificationsRead);
router.patch('/notifications/:id/read', allow('customer', 'admin', 'technician'), markInAppNotificationRead);

router.post('/internal/email/send', internalOnly, validate(sendEmailSchema), sendInternalEmail);
router.post('/internal/followups/result', internalOnly, validate(followUpResultSchema), recordFollowUpResult);

export default router;
