// Notifications module routes (internal, n8n): POST /api/internal/email/send sends one of our
// branded Brevo emails by type, protected by the X-Internal-Key header.
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { sendInternalEmail, INTERNAL_EMAIL_TYPES } from '../controllers/notifications.controller.js';
import { internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// n8n: which email to send and for which job.
const sendEmailSchema = z.object({
  type: z.enum(Object.keys(INTERNAL_EMAIL_TYPES), { error: `type must be one of: ${Object.keys(INTERNAL_EMAIL_TYPES).join(', ')}` }),
  appointmentId: z.string({ error: 'appointmentId is required' }).refine((v) => mongoose.isValidObjectId(v), { error: 'appointmentId is not valid' }),
});

const router = Router();

router.post('/internal/email/send', internalOnly, validate(sendEmailSchema), sendInternalEmail);

export default router;
