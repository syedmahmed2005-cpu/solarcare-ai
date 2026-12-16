// Customer Assistant routes: load/start a chat, send a RAG question and confirm a support
// handoff. All routes require the customer role and validated JSON bodies.
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getAssistant, getChatwootIdentity, startAssistantSession, sendAssistantMessage, escalateAssistant, chatwootWebhook,
} from '../controllers/assistant.controller.js';

const objectIdField = (label) => z.string({ error: `Choose ${label}` }).refine((value) => mongoose.isValidObjectId(value), { error: `Choose ${label}` });
const messageSchema = z.object({
  sessionId: objectIdField('a conversation').optional(),
  message: z.string({ error: 'Write a message' }).trim().min(2, { error: 'Write a message' }).max(1000, { error: 'Keep the message under 1000 characters' }),
});
const escalationSchema = z.object({
  sessionId: objectIdField('a conversation'),
  orderId: objectIdField('the order this is about'),
});

const router = Router();
router.get('/customer/assistant', allow('customer'), getAssistant);
router.get('/customer/assistant/chatwoot-identity', allow('customer'), getChatwootIdentity);
router.post('/customer/assistant/sessions', allow('customer'), startAssistantSession);
router.post('/customer/assistant/messages', allow('customer'), validate(messageSchema), sendAssistantMessage);
router.post('/customer/assistant/escalate', allow('customer'), validate(escalationSchema), escalateAssistant);
// Compact role-aware widget in every authenticated portal. Customer-specific routes above
// remain for the full customer assistant page and backwards compatibility.
router.get('/assistant', allow('customer', 'technician', 'admin'), getAssistant);
router.get('/assistant/chatwoot-identity', allow('customer', 'technician', 'admin'), getChatwootIdentity);
router.post('/assistant/sessions', allow('customer', 'technician', 'admin'), startAssistantSession);
router.post('/assistant/messages', allow('customer', 'technician', 'admin'), validate(messageSchema), sendAssistantMessage);
router.post('/webhooks/chatwoot', chatwootWebhook);

export default router;
