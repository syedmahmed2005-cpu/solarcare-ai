// Notification model (notifications): a log of every email (services/notify.js) and every
// WhatsApp message logged by n8n through /api/internal/whatsapp/outbox — dry-run or live,
// queued, sent, failed or skipped — with the error if any.
import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    channel: { type: String, enum: ['email', 'whatsapp', 'in_app'], required: true },
    type: { type: String, required: true }, // the event, e.g. "order_placed", "visit_reminder"
    to: String, // email address, or WhatsApp number 923XXXXXXXXX
    // WhatsApp only
    chatId: String, // WAHA chat id, e.g. 923001234567@c.us
    text: String,
    mediaUrl: String,
    mode: { type: String, enum: ['dry-run', 'live'] }, // dry-run = logged only, WAHA not called
    sourceWorkflow: String, // the n8n workflow that sent it
    payload: mongoose.Schema.Types.Mixed,
    // skipped = not sent on purpose (e.g. demo *.test address or service not configured)
    status: { type: String, enum: ['queued', 'sent', 'failed', 'skipped'], default: 'queued' },
    providerId: String, // e.g. Brevo messageId or WAHA message id
    error: String,
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// For the WhatsApp outbox list and the daily cap count.
notificationSchema.index({ channel: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
