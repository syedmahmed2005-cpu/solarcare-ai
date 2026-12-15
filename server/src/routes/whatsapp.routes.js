// WhatsApp module routes. n8n (X-Internal-Key): /api/internal/whatsapp/outbox (log a dry-run or
// live message), /api/internal/whatsapp/can-send (may this number get a message?) and
// /api/internal/whatsapp/awaiting-location (which visit a customer's location pin is for) and
// /api/internal/whatsapp/inbound (an incoming message from the "WhatsApp Inbound" workflow -> replies).
// Admin: /api/admin/whatsapp/outbox (the WhatsApp Outbox page) and /api/admin/whatsapp/simulate* (the
// WhatsApp Simulator, which posts to the n8n inbound webhook). The backend never calls WAHA.
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  logOutboxMessage, canSend, awaitingLocation, listOutbox, handleInbound, simulatorOptions, simulateInbound, simulateResult,
} from '../controllers/whatsapp.controller.js';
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

// n8n: one incoming WhatsApp message (already filtered: not ours, not a group or status broadcast).
const inboundSchema = z.object({
  messageId: z.string({ error: 'messageId is required' }).trim().min(1).max(200),
  from: z.string({ error: 'from is required' }).trim().min(5).max(60), // 923XXXXXXXXX@c.us
  type: z.enum(['text', 'location', 'image', 'video', 'audio', 'document', 'other']).default('text'),
  text: z.string().max(4096).optional().default(''),
  location: z
    .object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180), name: z.string().max(200).optional(), address: z.string().max(400).optional() })
    .optional(),
  media: z.object({ url: z.string().max(2000).optional(), mimetype: z.string().max(120).optional() }).optional(),
});

// Admin: one simulated incoming WhatsApp message (a customer, any number or a private @lid id; text or a location pin).
const simulateSchema = z
  .object({
    customerId: z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Choose a customer' }).optional(),
    phone: z.string().trim().max(20).optional(),
    lid: z.string().trim().regex(/^\d{8,20}(@lid)?$/i, { error: 'Enter a WhatsApp private id such as 123456789012345@lid' }).optional(),
    type: z.enum(['text', 'location']).default('text'),
    text: z.string().trim().max(1000).optional().default(''),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    name: z.string().trim().max(120).optional(),
    address: z.string().trim().max(300).optional(),
  })
  .refine((b) => b.customerId || b.phone || b.lid, { error: 'Choose a customer or enter a number', path: ['phone'] })
  .refine((b) => (b.type === 'location' ? b.latitude !== undefined && b.longitude !== undefined : b.text.length > 0), {
    error: 'Write a message (or send a location pin)', path: ['text'],
  });

const router = Router();

router.post('/internal/whatsapp/outbox', internalOnly, validate(outboxSchema), logOutboxMessage);
router.get('/internal/whatsapp/can-send', internalOnly, canSend);
router.get('/internal/whatsapp/awaiting-location', internalOnly, awaitingLocation);
router.post('/internal/whatsapp/inbound', internalOnly, validate(inboundSchema), handleInbound);

router.get('/admin/whatsapp/outbox', allow('admin'), listOutbox);
router.get('/admin/whatsapp/simulator', allow('admin'), simulatorOptions);
router.post('/admin/whatsapp/simulate', allow('admin'), validate(simulateSchema), simulateInbound);
router.get('/admin/whatsapp/simulate/:messageId', allow('admin'), simulateResult);

export default router;
