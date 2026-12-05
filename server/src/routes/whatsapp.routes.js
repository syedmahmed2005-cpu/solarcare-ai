// WhatsApp module routes. n8n (X-Internal-Key): /api/internal/whatsapp/outbox (log a dry-run or
// live message), /api/internal/whatsapp/can-send (may this number get a message?) and
// /api/internal/whatsapp/awaiting-location (which visit a customer's location pin is for).
// Admin: /api/admin/whatsapp/outbox (the WhatsApp Outbox page). The backend never calls WAHA.
import { Router } from 'express';
import { z } from 'zod';
import { logOutboxMessage, canSend, awaitingLocation, listOutbox } from '../controllers/whatsapp.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// n8n: one WhatsApp message to log (dry-run, or the result of a live send).
const outboxSchema = z.object({
  to: z.string({ error: 'to is required' }).trim().min(1).max(40),
  chatId: z.string().trim().max(60).optional(),
  text: z.string().max(4096).optional().default(''),
  mediaUrl: z.string().trim().max(2000).optional(),
  event: z.string({ error: 'event is required' }).trim().min(1).max(60),
  mode: z.enum(['dry-run', 'live'], { error: 'mode must be dry-run or live' }),
  status: z.enum(['queued', 'sent', 'failed', 'skipped'], { error: 'status must be queued, sent, failed or skipped' }),
  error: z.string().trim().max(1000).optional(),
  sourceWorkflow: z.string().trim().max(120).optional(),
  providerId: z.string().trim().max(200).optional(),
});

const router = Router();

router.post('/internal/whatsapp/outbox', internalOnly, validate(outboxSchema), logOutboxMessage);
router.get('/internal/whatsapp/can-send', internalOnly, canSend);
router.get('/internal/whatsapp/awaiting-location', internalOnly, awaitingLocation);

router.get('/admin/whatsapp/outbox', allow('admin'), listOutbox);

export default router;
